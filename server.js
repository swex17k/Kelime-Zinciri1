const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

const kelimeListesiYolu = path.join(__dirname, 'kelimeler.txt');
const kelimeListesi = new Set(fs.readFileSync(kelimeListesiYolu, 'utf-8').split('\n').map(kelime => kelime.trim().toLowerCase()));

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const rooms = {};
const connectedUsers = {};

function guncelOyuncuListesiGonder(roomId) {
    if (!rooms[roomId]) return;
    const oyuncuListesi = Object.values(rooms[roomId].players).map(oyuncu => ({ name: oyuncu.name, lives: oyuncu.lives }));
    io.to(roomId).emit('oyuncular', oyuncuListesi);
    console.log(`Sunucu: Oda ${roomId} için güncel oyuncu listesi gönderildi:`, oyuncuListesi);
}

// Yeni: Sıra bilgisini gönderen fonksiyon
function siradakiOyuncuyuGonder(roomId) {
    if (!rooms[roomId] || rooms[roomId].playerOrder.length === 0) return;
    const room = rooms[roomId];
    const siradakiOyuncuId = room.playerOrder[room.currentPlayerIndex];
    const siradakiOyuncuAdi = room.players[siradakiOyuncuId].name;
    io.to(roomId).emit('siradakiOyuncu', siradakiOyuncuAdi);
    console.log(`Sunucu: Oda ${roomId} için sıra ${siradakiOyuncuAdi} adlı oyuncuda.`);
}

// Güncel aktif oda listesini lobideki tüm kullanıcılara gönderen fonksiyon
function guncelOdaListesiGonder() {
    const activeRooms = Object.values(rooms).map(room => ({
        id: Object.keys(room.players)[0], // Oda ID'si yerine kurucunun ID'si (daha okunabilir olması için)
        playersCount: Object.keys(room.players).length,
        maxPlayers: room.maxPlayers // Yeni: Max oyuncu sayısını gönderiyoruz
    }));
    io.emit('activeRooms', activeRooms);
    console.log('Sunucu: Aktif oda listesi gönderildi:', activeRooms);
}


io.on('connection', (socket) => {
    const oyuncuID = socket.id;
    console.log(`Sunucu: Yeni bir kullanıcı bağlandı (ID: ${oyuncuID})`);
    
    guncelOdaListesiGonder();

    socket.on('login', (username) => {
        console.log(`Sunucu: 'login' event'i alındı. Kullanıcı adı: "${username}"`);
        if (!username || username.trim() === '') {
            socket.emit('mesaj', 'Kullanıcı adı boş bırakılamaz.');
            return;
        }
        connectedUsers[oyuncuID] = { name: username.trim(), roomId: null };
        console.log(`Sunucu: Kullanıcı giriş yaptı: ${username} (ID: ${oyuncuID})`);
        
        console.log(`Sunucu: 'loginSuccess' event'i gönderiliyor.`);
        socket.emit('loginSuccess');
        guncelOdaListesiGonder();
    });

    socket.on('createRoom', ({ maxLives, maxPlayers }) => { // Yeni: object olarak alıyoruz
        console.log(`Sunucu: 'createRoom' event'i alındı. Can: ${maxLives}, Max Oyuncu: ${maxPlayers}`);
        const user = connectedUsers[oyuncuID];
        if (!user) {
            socket.emit('mesaj', 'Giriş yapmalısın.');
            return;
        }

        const lives = parseInt(maxLives) || 3;
        const playersLimit = parseInt(maxPlayers) || 10;
        
        const roomId = 'room-' + Date.now();
        rooms[roomId] = {
            players: { [oyuncuID]: { name: user.name, id: oyuncuID, lives: lives } },
            playerOrder: [oyuncuID], // Yeni: Oyuncu sıralaması
            currentPlayerIndex: 0, // Yeni: Sıradaki oyuncunun indeksi
            lastWord: 'kelime',
            usedWords: new Set(),
            maxLives: lives,
            maxPlayers: playersLimit // Yeni: Maksimum oyuncu sayısı
        };
        user.roomId = roomId;

        socket.join(roomId);

        console.log(`Sunucu: Oda oluşturuldu: ${roomId} (Oluşturan: ${user.name}, Can: ${lives}, Max Oyuncu: ${playersLimit})`);
        io.to(roomId).emit('mesaj', `Oyun başladı! Hoş geldin ${user.name}! Oyun "${rooms[roomId].lastWord}" kelimesiyle başladı. Herkesin ${lives} canı var.`);
        socket.emit('roomJoined', { id: roomId });
        guncelOyuncuListesiGonder(roomId);
        siradakiOyuncuyuGonder(roomId); // Oyunu başlatan kişi ilk sıradadır
        guncelOdaListesiGonder();
    });
    
    socket.on('joinRoom', (roomId) => {
        console.log(`Sunucu: 'joinRoom' event'i alındı. Oda ID: ${roomId}`);
        const user = connectedUsers[oyuncuID];
        const room = rooms[roomId];

        if (!user || !room) {
            socket.emit('mesaj', 'Odaya katılamadın. Oda mevcut değil veya bir hata oluştu.');
            return;
        }

        if (Object.keys(room.players).length >= room.maxPlayers) {
            socket.emit('mesaj', 'Maalesef, oda dolu.');
            return;
        }
        
        room.players[oyuncuID] = { name: user.name, id: oyuncuID, lives: room.maxLives };
        room.playerOrder.push(oyuncuID); // Yeni: Oyuncuyu sıraya ekle
        user.roomId = roomId;

        socket.join(roomId);
        
        console.log(`Sunucu: ${user.name} kullanıcısı ${roomId} odasına katıldı.`);
        io.to(roomId).emit('mesaj', `${user.name} odaya katıldı!`);
        socket.emit('roomJoined', { id: roomId });
        guncelOyuncuListesiGonder(roomId);
        siradakiOyuncuyuGonder(roomId);
        guncelOdaListesiGonder();
    });


    socket.on('gonderilen kelime', (yeniKelime) => {
        console.log(`Sunucu: 'gonderilen kelime' event'i alındı. Kelime: "${yeniKelime}"`);
        const user = connectedUsers[oyuncuID];
        if (!user || !user.roomId || !rooms[user.roomId]) {
            socket.emit('mesaj', 'Bir odaya katılmalısın.');
            return;
        }

        const room = rooms[user.roomId];
        const player = room.players[oyuncuID];

        // Sadece sıradaki oyuncu kelime gönderebilir
        if (room.playerOrder[room.currentPlayerIndex] !== oyuncuID) {
            socket.emit('mesaj', 'Sıra sende değil, bekle.');
            return;
        }

        const yeniKelimeKucuk = yeniKelime.trim().toLowerCase();
        const sonHarf = room.lastWord.slice(-1);

        const kelimeGecerliMi = yeniKelimeKucuk.startsWith(sonHarf) &&
                                !room.usedWords.has(yeniKelimeKucuk) &&
                                kelimeListesi.has(yeniKelimeKucuk);

        if (kelimeGecerliMi) {
            room.lastWord = yeniKelimeKucuk;
            room.usedWords.add(yeniKelimeKucuk);
            
            io.to(user.roomId).emit('son kelime', room.lastWord);
            io.to(user.roomId).emit('mesaj', `${user.name}: ${yeniKelimeKucuk}`);

            // Sıradaki oyuncuyu güncelle
            room.currentPlayerIndex = (room.currentPlayerIndex + 1) % room.playerOrder.length;
            siradakiOyuncuyuGonder(user.roomId);

        } else {
            player.lives--;
            guncelOyuncuListesiGonder(user.roomId);
            
            if (player.lives <= 0) {
                io.to(user.roomId).emit('mesaj', `${user.name} yanlış kelime yazdığı için elendi!`);
                delete room.players[oyuncuID];

                // Oyuncuyu sıradan çıkar
                const elenenIndex = room.playerOrder.indexOf(oyuncuID);
                if (elenenIndex > -1) {
                    room.playerOrder.splice(elenenIndex, 1);
                }
                
                guncelOyuncuListesiGonder(user.roomId);
                guncelOdaListesiGonder();
                
                if (Object.keys(room.players).length <= 1) {
                    const kalanOyuncuId = Object.keys(room.players)[0];
                    if (kalanOyuncuId) {
                         const kazananAdi = room.players[kalanOyuncuId].name;
                         io.to(user.roomId).emit('mesaj', `Oyun bitti! Kazanan: ${kazananAdi}!`);
                    } else {
                         io.to(user.roomId).emit('mesaj', 'Oyun bitti! Kazanan yok.');
                    }
                } else {
                    // Elenen oyuncudan sonra sıradaki oyuncuyu doğru ayarla
                    if (room.currentPlayerIndex >= room.playerOrder.length) {
                        room.currentPlayerIndex = 0;
                    }
                    siradakiOyuncuyuGonder(user.roomId);
                }

            } else {
                let hataMesaji = `"${yeniKelime}" kelimesi geçersiz. Kalan can: ${player.lives}. `;
                if (!yeniKelimeKucuk.startsWith(sonHarf)) {
                    hataMesaji += `Bir önceki kelimenin ("${room.lastWord}") son harfiyle başlamıyor.`;
                } else if (room.usedWords.has(yeniKelimeKucuk)) {
                    hataMesaji += `Bu kelime daha önce kullanıldı.`;
                } else if (!kelimeListesi.has(yeniKelimeKucuk)) {
                    hataMesaji += `Böyle bir kelime yok.`;
                }
                socket.emit('mesaj', hataMesaji);
            }
        }
    });

    socket.on('disconnect', () => {
        const user = connectedUsers[oyuncuID];
        if (user) {
            console.log(`Sunucu: Kullanıcı ayrıldı: ${user.name} (ID: ${oyuncuID})`);
            if (user.roomId && rooms[user.roomId]) {
                const room = rooms[user.roomId];
                delete room.players[oyuncuID];

                const ayrilanIndex = room.playerOrder.indexOf(oyuncuID);
                if (ayrilanIndex > -1) {
                    room.playerOrder.splice(ayrilanIndex, 1);
                    if (room.currentPlayerIndex >= room.playerOrder.length) {
                        room.currentPlayerIndex = 0;
                    }
                }

                console.log(`Sunucu: Oda ${user.roomId} içinden oyuncu çıkarıldı.`);
                
                guncelOyuncuListesiGonder(user.roomId);
                guncelOdaListesiGonder();
                
                if (Object.keys(room.players).length <= 1) {
                    io.to(user.roomId).emit('mesaj', 'Oyunda sadece bir kişi kaldı. Oyun bitti.');
                    
                    if (Object.keys(room.players).length === 0) {
                        delete rooms[user.roomId];
                        console.log(`Sunucu: Oda ${user.roomId} boş olduğu için silindi.`);
                    }
                } else {
                    siradakiOyuncuyuGonder(user.roomId);
                }
            }
            delete connectedUsers[oyuncuID];
            guncelOdaListesiGonder();
        } else {
            console.log(`Sunucu: Giriş yapmamış bir kullanıcı ayrıldı (ID: ${oyuncuID})`);
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Sunucu http://localhost:${PORT} adresinde çalışıyor`);
});