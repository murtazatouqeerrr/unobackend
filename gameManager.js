class GameManager {
  constructor() {
    this.rooms = new Map();
  }

  generateRoomCode() {
    let code;
    let attempts = 0;
    do {
      code = Math.random().toString(36).substring(2, 8).toUpperCase();
      attempts++;
      if (attempts > 100) {
        // Fallback to timestamp-based code if too many collisions
        code = Date.now().toString(36).substring(-6).toUpperCase();
        break;
      }
    } while (this.rooms.has(code));
    return code;
  }

  createRoom(playerId, playerName, avatar) {
    // Sanitize inputs
    const sanitizedName = this.sanitizeInput(playerName);
    const sanitizedAvatar = this.sanitizeInput(avatar);
    
    const roomCode = this.generateRoomCode();
    this.rooms.set(roomCode, {
      code: roomCode,
      players: [{ id: playerId, name: sanitizedName, avatar: sanitizedAvatar, hand: [], calledUno: false }],
      host: playerId,
      started: false,
      deck: [],
      discardPile: [],
      currentPlayerIndex: 0,
      direction: 1,
      rules: { stacking: false, jumpIn: false, sevenZero: false }
    });
    return roomCode;
  }

  sanitizeInput(input) {
    if (typeof input !== 'string') return '';
    // Remove HTML tags and limit length
    return input.replace(/<[^>]*>/g, '').substring(0, 50).trim();
  }

  joinRoom(roomCode, playerId, playerName, avatar) {
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { success: false, message: 'Room not found' };
    }
    if (room.started) {
      return { success: false, message: 'Game already started' };
    }
    if (room.players.length >= 10) {
      return { success: false, message: 'Room is full' };
    }
    
    // Check if player already exists (prevent duplicates)
    const existingPlayer = room.players.find(p => p.id === playerId);
    if (existingPlayer) {
      return { success: false, message: 'You are already in this room' };
    }
    
    // Sanitize inputs
    const sanitizedName = this.sanitizeInput(playerName);
    const sanitizedAvatar = this.sanitizeInput(avatar);
    
    room.players.push({ id: playerId, name: sanitizedName, avatar: sanitizedAvatar, hand: [], calledUno: false });
    return { success: true };
  }

  getRoom(roomCode) {
    return this.rooms.get(roomCode);
  }

  startGame(roomCode, rules = {}) {
    console.log('GameManager.startGame called:', roomCode, rules);
    const room = this.rooms.get(roomCode);
    console.log('Room found:', room ? 'yes' : 'no');
    if (room) console.log('Players count:', room.players.length);
    
    if (!room || room.players.length < 2) return null;

    room.rules = rules;
    room.deck = this.createDeck();
    room.deck = this.shuffleDeck(room.deck);
    
    // Deal 7 cards to each player
    room.players.forEach(player => {
      player.hand = room.deck.splice(0, 7);
      player.calledUno = false;
    });

    // First card on discard pile (make sure it's not wild)
    let firstCard = room.deck.pop();
    while (firstCard.color === 'wild') {
      room.deck.unshift(firstCard);
      firstCard = room.deck.pop();
    }
    room.discardPile = [firstCard];
    room.currentColor = firstCard.color;
    room.currentPlayerIndex = 0;
    room.started = true;

    return this.getGameState(room);
  }

  createDeck() {
    const colors = ['red', 'yellow', 'green', 'blue'];
    const deck = [];

    colors.forEach(color => {
      deck.push({ color, value: '0' });
      for (let i = 1; i <= 9; i++) {
        deck.push({ color, value: String(i) });
        deck.push({ color, value: String(i) });
      }
      ['skip', 'reverse', 'draw2'].forEach(action => {
        deck.push({ color, value: action });
        deck.push({ color, value: action });
      });
    });

    for (let i = 0; i < 4; i++) {
      deck.push({ color: 'wild', value: 'wild' });
      deck.push({ color: 'wild', value: 'draw4' });
    }

    return deck;
  }

  shuffleDeck(deck) {
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  playCard(roomCode, playerId, cardIndex, chosenColor = null) {
    const room = this.rooms.get(roomCode);
    if (!room || !room.started) return { success: false, message: 'Game not started' };

    const playerIndex = room.players.findIndex(p => p.id === playerId);
    if (playerIndex !== room.currentPlayerIndex) {
      return { success: false, message: 'Not your turn' };
    }

    const player = room.players[playerIndex];
    
    // Validate card index
    if (cardIndex < 0 || cardIndex >= player.hand.length) {
      return { success: false, message: 'Invalid card index' };
    }
    
    const card = player.hand[cardIndex];

    if (!this.isValidPlay(card, room)) {
      return { success: false, message: 'Invalid card' };
    }

    // Wild cards need color selection
    if (card.color === 'wild' && !chosenColor) {
      return { success: false, message: 'Must choose a color' };
    }
    
    // Validate chosen color
    if (chosenColor && !['red', 'blue', 'green', 'yellow'].includes(chosenColor)) {
      return { success: false, message: 'Invalid color choice' };
    }

    player.hand.splice(cardIndex, 1);
    room.discardPile.push(card);

    // Set current color
    if (card.color === 'wild') {
      room.currentColor = chosenColor;
    } else {
      room.currentColor = card.color;
    }

    this.handleCardEffect(room, card);

    // Check for winner and UNO enforcement
    if (player.hand.length === 0) {
      room.winner = player.name;
    } else if (player.hand.length === 1 && !player.calledUno) {
      // Penalty: draw 2 cards for not calling UNO
      if (room.deck.length < 2) {
        this.reshuffleDeck(room);
      }
      player.hand.push(...room.deck.splice(0, Math.min(2, room.deck.length)));
    }

    return { success: true, game: this.getGameState(room) };
  }

  isValidPlay(card, room) {
    if (!card || !room) return false;
    if (card.color === 'wild') return true;
    
    if (room.discardPile.length === 0) return false;
    
    const topCard = room.discardPile[room.discardPile.length - 1];
    const currentColor = room.currentColor;
    
    // Can match by color, number, or action/symbol
    return card.color === currentColor || card.value === topCard.value;
  }

  handleCardEffect(room, card) {
    switch (card.value) {
      case 'skip':
        this.nextTurn(room);
        break;
      case 'reverse':
        room.direction *= -1;
        // In 2-player game, reverse acts as skip
        if (room.players.length === 2) {
          this.nextTurn(room);
        }
        break;
      case 'draw2':
        // Next player draws 2 cards THEN their turn is skipped
        this.nextTurn(room);
        const nextPlayer = room.players[room.currentPlayerIndex];
        if (nextPlayer) {
          if (room.deck.length < 2) {
            this.reshuffleDeck(room);
          }
          nextPlayer.hand.push(...room.deck.splice(0, Math.min(2, room.deck.length)));
          this.nextTurn(room); // Skip their turn
        }
        return;
      case 'draw4':
        // Next player draws 4 cards THEN their turn is skipped
        this.nextTurn(room);
        const targetPlayer = room.players[room.currentPlayerIndex];
        if (targetPlayer) {
          if (room.deck.length < 4) {
            this.reshuffleDeck(room);
          }
          targetPlayer.hand.push(...room.deck.splice(0, Math.min(4, room.deck.length)));
          this.nextTurn(room); // Skip their turn
        }
        return;
    }
    this.nextTurn(room);
  }

  reshuffleDeck(room) {
    if (room.discardPile.length <= 1) return; // Keep at least top card
    
    // Take all but top card from discard pile
    const cardsToShuffle = room.discardPile.splice(0, room.discardPile.length - 1);
    room.deck = this.shuffleDeck(cardsToShuffle);
  }

  nextTurn(room) {
    room.currentPlayerIndex = (room.currentPlayerIndex + room.direction + room.players.length) % room.players.length;
  }

  drawCard(roomCode, playerId) {
    const room = this.rooms.get(roomCode);
    if (!room || !room.started) return { success: false };
    
    const playerIndex = room.players.findIndex(p => p.id === playerId);
    
    if (playerIndex !== room.currentPlayerIndex) {
      return { success: false };
    }

    const player = room.players[playerIndex];
    
    // Check if deck is empty and reshuffle
    if (room.deck.length === 0) {
      this.reshuffleDeck(room);
    }
    
    // If still no cards available, can't draw
    if (room.deck.length === 0) {
      return { success: false, message: 'No cards available' };
    }

    const drawnCard = room.deck.pop();
    if (drawnCard) {
      player.hand.push(drawnCard);
    }
    
    this.nextTurn(room);

    return { success: true, game: this.getGameState(room) };
  }

  callUno(roomCode, playerId) {
    const room = this.rooms.get(roomCode);
    const player = room.players.find(p => p.id === playerId);
    if (player) player.calledUno = true;
  }

  resetGame(roomCode) {
    const room = this.rooms.get(roomCode);
    if (!room) return null;

    // Clear turn timer
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }

    room.started = false;
    room.deck = [];
    room.discardPile = [];
    room.currentPlayerIndex = 0;
    room.direction = 1;
    room.currentColor = null;
    room.winner = null;
    
    room.players.forEach(player => {
      player.hand = [];
      player.calledUno = false;
    });

    return room;
  }

  removePlayer(playerId) {
    for (const [roomCode, room] of this.rooms.entries()) {
      const index = room.players.findIndex(p => p.id === playerId);
      if (index !== -1) {
        // Clear turn timer before removing player
        if (room.turnTimer) {
          clearTimeout(room.turnTimer);
          room.turnTimer = null;
        }
        
        room.players.splice(index, 1);
        
        // Host migration: assign new host if current host left
        if (room.host === playerId && room.players.length > 0) {
          room.host = room.players[0].id;
        }
        
        if (room.players.length === 0) {
          this.rooms.delete(roomCode);
        }
        return roomCode;
      }
    }
    return null;
  }

  getGameState(room, playerId = null) {
    const state = {
      players: room.players.map(p => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        cardCount: p.hand.length,
        calledUno: p.calledUno
      })),
      currentPlayerIndex: room.currentPlayerIndex,
      topCard: room.discardPile[room.discardPile.length - 1],
      currentColor: room.currentColor,
      deckCount: room.deck.length,
      winner: room.winner,
      rules: room.rules
    };

    if (playerId) {
      const player = room.players.find(p => p.id === playerId);
      if (player) {
        state.myHand = player.hand;
      }
    }

    return state;
  }

  sendGameStateToAll(io, roomCode) {
    const room = this.rooms.get(roomCode);
    if (!room) return;

    // Clear any existing turn timers
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
    }

    room.players.forEach(player => {
      const gameState = this.getGameState(room, player.id);
      io.to(player.id).emit('gameUpdate', gameState);
    });

    // Start turn timer for current player (10 seconds)
    if (room.started && !room.winner) {
      room.turnTimer = setTimeout(() => {
        this.autoPlayTurn(io, roomCode);
      }, 10000); // 10 seconds
    }
  }

  autoPlayTurn(io, roomCode) {
    const room = this.rooms.get(roomCode);
    if (!room || !room.started || room.winner) return;

    // Validate current player exists
    if (room.currentPlayerIndex < 0 || room.currentPlayerIndex >= room.players.length) {
      return;
    }

    const currentPlayer = room.players[room.currentPlayerIndex];
    if (!currentPlayer) return;
    
    // Try to play a valid card
    let cardPlayed = false;
    for (let i = 0; i < currentPlayer.hand.length; i++) {
      const card = currentPlayer.hand[i];
      if (this.isValidPlay(card, room)) {
        // Auto-play this card
        const chosenColor = card.color === 'wild' ? ['red', 'blue', 'green', 'yellow'][Math.floor(Math.random() * 4)] : null;
        const result = this.playCard(roomCode, currentPlayer.id, i, chosenColor);
        if (result.success) {
          cardPlayed = true;
          io.to(roomCode).emit('autoPlayed', { playerName: currentPlayer.name });
          this.sendGameStateToAll(io, roomCode);
          break;
        }
      }
    }

    // If no valid card, draw a card
    if (!cardPlayed) {
      this.drawCard(roomCode, currentPlayer.id);
      io.to(roomCode).emit('autoPlayed', { playerName: currentPlayer.name });
      this.sendGameStateToAll(io, roomCode);
    }
  }
}

module.exports = GameManager;
