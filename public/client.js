const socket = io();

// HTML elementlerini seç
const loginContainer = document.getElementById('login-container');
const lobbyContainer = document.getElementById('lobby-container');
const gameContainer = document.getElementById('game-container');
const loginForm = document.getElementById('login-form');
const usernameInput = document.getElementById('username-input');
const createRoomBtn = document.getElementById('create-room-btn');
const maxLivesInput = document.getElementById('max-lives-input');
const maxPlayersInput = document.getElementById('max-players-input'); // Yeni
const roomIdDisplay = document.getElementById('room-id-display');
const activeRoomsList = document.getElementById('active-rooms');
const currentPlayerNameSpan = document.getElementById('current-player-name'); // Yeni

const wordForm = document.getElementById('word-form');
const wordInput = document.getElementById('word-input');
const messages = document.getElementById('messages');
const playersList = document.getElementById('players');
const lastWordSpan = document.getElementById('last-word');

let currentRoomId = null;

// Kullanıcı adı girişini işle
loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const username = usernameInput.value.trim();
    if (username) {
        console.log(`Client: 'login' event'i gönderiliyor. Kullanıcı Adı: "${username}"`);
        socket.emit('login', username);
    } else {
        console.log("Client: Kullanıcı adı boş bırakıldı.");
    }
});

// Sunucudan gelen giriş onayı (loginSuccess) mesajını dinle
socket.on('loginSuccess', () => {
    console.log("Client: Sunucudan 'loginSuccess' onayı alındı. Ekranlar değiştiriliyor.");
    loginContainer.style.display = 'none';
    lobbyContainer.style.display = 'flex';
});

// Oda oluşturma butonunu işle
createRoomBtn.addEventListener('click', () => {
    const maxLives = maxLivesInput.value;
    const maxPlayers = maxPlayersInput.value; // Yeni
    console.log(`Client: 'createRoom' event'i gönderiliyor. Can: ${maxLives}, Max Oyuncu: ${maxPlayers}`);
    socket.emit('createRoom', { maxLives, maxPlayers }); // Yeni: object olarak gönderiyoruz
});

// Kelime gönderme formu
wordForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const word = wordInput.value;
    if (word) {
        console.log(`Client: 'gonderilen kelime' event'i gönderiliyor. Kelime: "${word}"`);
        socket.emit('gonderilen kelime', word);
        wordInput.value = '';
    }
});

// Sunucudan gelen aktif oda listesini dinle
socket.on('activeRooms', (rooms) => {
    activeRoomsList.innerHTML = '';
    if (rooms.length > 0) {
        rooms.forEach(room => {
            const li = document.createElement('li');
            li.innerHTML = `
                <span>Oda: ${room.id.substring(0, 8)} (${room.playersCount} / ${room.maxPlayers} oyuncu)</span>
                <button class="join-room-btn" data-room-id="${room.id}">Katıl</button>
            `;
            activeRoomsList.appendChild(li);
        });
    } else {
        activeRoomsList.innerHTML = '<li>Henüz aktif bir oda yok. İlk odayı sen oluştur!</li>';
    }
    
    // Katıl butonlarına event listener ekle
    document.querySelectorAll('.join-room-btn').forEach(button => {
        button.addEventListener('click', (e) => {
            const roomId = e.target.getAttribute('data-room-id');
            socket.emit('joinRoom', roomId);
        });
    });
});

// Sunucudan gelen mesajları dinle
socket.on('mesaj', (msg) => {
    console.log(`Client: Sunucudan mesaj alındı: "${msg}"`);
    const li = document.createElement('li');
    li.textContent = msg;
    // Özel mesaj türleri için CSS sınıfı ekleyelim
    if (msg.includes('oyun bitti') || msg.includes('elendi') || msg.includes('kazandı')) {
        li.classList.add('game-message');
    }
    if (msg.includes('kazandı')) {
        li.classList.add('game-winner');
    }
    if (msg.includes('Oyun bitti') || msg.includes('elendi')) {
        li.classList.add('game-end');
    }
    messages.appendChild(li);
    messages.scrollTop = messages.scrollHeight;
});

// Sunucudan gelen son kelimeyi dinle
socket.on('son kelime', (word) => {
    console.log(`Client: Son kelime güncellendi: "${word}"`);
    lastWordSpan.textContent = word;
});

// Sunucudan gelen oyuncu listesini dinle
socket.on('oyuncular', (players) => {
    console.log("Client: Oyuncu listesi güncellendi.", players);
    playersList.innerHTML = '';
    players.forEach(player => {
        const li = document.createElement('li');
        li.textContent = player.name;

        const livesSpan = document.createElement('span');
        livesSpan.textContent = `(${player.lives} can)`;
        livesSpan.className = 'player-lives';
        
        if (player.lives <= 1) {
             livesSpan.style.color = '#ff4d4d';
        }

        li.appendChild(livesSpan);
        playersList.appendChild(li);
    });
});

// Yeni: Sunucudan gelen sıra bilgisini dinle
socket.on('siradakiOyuncu', (playerName) => {
    console.log(`Client: Sıra "${playerName}" adlı oyuncuya geçti.`);
    currentPlayerNameSpan.textContent = playerName;

    // Oyuncu listesini dolaşarak sıradaki oyuncuyu vurgula
    const playerItems = playersList.querySelectorAll('li');
    playerItems.forEach(li => {
        if (li.textContent.includes(playerName)) {
            li.classList.add('current-turn');
        } else {
            li.classList.remove('current-turn');
        }
    });
});


// Oda oluşturulduğunu veya odaya katıldığını dinle
socket.on('roomJoined', (roomInfo) => {
    console.log(`Client: Odaya katılım onayı alındı. Oda ID: ${roomInfo.id}`);
    currentRoomId = roomInfo.id;
    lobbyContainer.style.display = 'none';
    gameContainer.style.display = 'flex';
    roomIdDisplay.textContent = `Oda: ${currentRoomId.substring(0, 8)}`;
    socket.emit('guncelDurumIste');
});

console.log("Client script'i yüklendi ve çalışıyor.");