const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const GameManager = require('./gameManager');
const ChatFilter = require('./chatFilter');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

app.use(express.static(path.join(__dirname, '../client')));

const gameManager = new GameManager();
const chatFilter = new ChatFilter();

io.on('connection', (socket) => {
  console.log('Player connected:', socket.id);

  socket.on('createRoom', (data) => {
    console.log('createRoom received:', data);
    const roomCode = gameManager.createRoom(socket.id, data.name, data.avatar);
    socket.join(roomCode);
    socket.emit('roomCreated', { roomCode, playerId: socket.id });
    io.to(roomCode).emit('playerJoined', gameManager.getRoom(roomCode));
  });

  socket.on('joinRoom', (data) => {
    console.log('joinRoom received:', data);
    const result = gameManager.joinRoom(data.roomCode, socket.id, data.name, data.avatar);
    if (result.success) {
      socket.join(data.roomCode);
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
        // Check for profanity
        if (chatFilter.containsProfanity(data.message)) {
          // Send warning to the player who sent inappropriate message
          socket.emit('chatWarning', chatFilter.getWarning());
          
          // Filter the message
          const filteredMessage = chatFilter.filterMessage(data.message);
          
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
            message: data.message,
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

  socket.on('disconnect', () => {
    console.log('Player disconnected:', socket.id);
    const roomCode = gameManager.removePlayer(socket.id);
    if (roomCode) {
      io.to(roomCode).emit('playerLeft', gameManager.getRoom(roomCode));
    }
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
