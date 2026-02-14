const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const GameManager = require('./gameManager');
const ChatFilter = require('./chatFilter');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  pingTimeout: 60000,
  pingInterval: 25000
});

app.use(express.static(path.join(__dirname, '../client')));

const gameManager = new GameManager();
const chatFilter = new ChatFilter();

// Track player connections to prevent duplicates
const playerConnections = new Map();

io.on('connection', (socket) => {
  console.log('Player connected:', socket.id);

  socket.on('createRoom', (data) => {
    console.log('createRoom received:', data);
    
    // Prevent duplicate room creation
    if (playerConnections.has(socket.id)) {
      socket.emit('error', 'You already have an active room');
      return;
    }
    
    const roomCode = gameManager.createRoom(socket.id, data.name, data.avatar);
    socket.join(roomCode);
    playerConnections.set(socket.id, roomCode);
    socket.emit('roomCreated', { roomCode, playerId: socket.id });
    io.to(roomCode).emit('playerJoined', gameManager.getRoom(roomCode));
  });

  socket.on('joinRoom', (data) => {
    console.log('joinRoom received:', data);
    
    // Check if already in a room
    if (playerConnections.has(socket.id)) {
      const existingRoom = playerConnections.get(socket.id);
      if (existingRoom === data.roomCode) {
        socket.emit('error', 'You are already in this room');
        return;
      }
    }
    
    const result = gameManager.joinRoom(data.roomCode, socket.id, data.name, data.avatar);
    if (result.success) {
      socket.join(data.roomCode);
      playerConnections.set(socket.id, data.roomCode);
      socket.emit('roomJoined', { roomCode: data.roomCode, playerId: socket.id });
      io.to(data.roomCode).emit('playerJoined', gameManager.getRoom(data.roomCode));
    } else {
      socket.emit('error', result.message);
    }
  });

  socket.on('startGame', (data) => {
    console.log('startGame received:', data);
    const game = gameManager.startGame(data.roomCode, data.rules);
    console.log('Game started:', game ? 'success' : 'failed');
    if (game) {
      gameManager.sendGameStateToAll(io, data.roomCode);
    }
  });

  socket.on('chatMessage', (data) => {
    const room = gameManager.getRoom(data.roomCode);
    if (room) {
      const player = room.players.find(p => p.id === socket.id);
      if (player) {
        // Validate message length (max 500 characters)
        const message = data.message.substring(0, 500);
        
        // Check for profanity
        if (chatFilter.containsProfanity(message)) {
          // Send warning to the player who sent inappropriate message
          socket.emit('chatWarning', chatFilter.getWarning());
          
          // Filter the message
          const filteredMessage = chatFilter.filterMessage(message);
          
          io.to(data.roomCode).emit('chatMessage', {
            playerName: player.name,
            avatar: player.avatar,
            message: filteredMessage,
            filtered: true
          });
        } else {
          // Send normal message
          io.to(data.roomCode).emit('chatMessage', {
            playerName: player.name,
            avatar: player.avatar,
            message: message,
            filtered: false
          });
        }
      }
    }
  });

  socket.on('reaction', (data) => {
    io.to(data.roomCode).emit('reaction', {
      playerName: data.playerName,
      emoji: data.emoji
    });
  });

  socket.on('playCard', ({ roomCode, cardIndex, chosenColor }) => {
    const result = gameManager.playCard(roomCode, socket.id, cardIndex, chosenColor);
    if (result.success) {
      gameManager.sendGameStateToAll(io, roomCode);
    } else {
      socket.emit('error', result.message);
    }
  });

  socket.on('drawCard', (roomCode) => {
    const result = gameManager.drawCard(roomCode, socket.id);
    if (result.success) {
      gameManager.sendGameStateToAll(io, roomCode);
    }
  });

  socket.on('callUno', (roomCode) => {
    gameManager.callUno(roomCode, socket.id);
    io.to(roomCode).emit('unoCalled', socket.id);
  });

  socket.on('playAgain', (roomCode) => {
    const room = gameManager.resetGame(roomCode);
    if (room) {
      io.to(roomCode).emit('playerJoined', room);
    }
  });

  socket.on('rejoinRoom', (data) => {
    const room = gameManager.getRoom(data.roomCode);
    if (room) {
      const player = room.players.find(p => p.id === data.playerId);
      if (player) {
        // Player exists, just rejoin the socket room
        socket.join(data.roomCode);
        playerConnections.set(socket.id, data.roomCode);
        
        if (room.started) {
          gameManager.sendGameStateToAll(io, data.roomCode);
        } else {
          io.to(data.roomCode).emit('playerJoined', room);
        }
      }
    }
  });

  socket.on('disconnect', () => {
    console.log('Player disconnected:', socket.id);
    playerConnections.delete(socket.id);
    const roomCode = gameManager.removePlayer(socket.id);
    if (roomCode) {
      const room = gameManager.getRoom(roomCode);
      if (room) {
        io.to(roomCode).emit('playerLeft', room);
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
