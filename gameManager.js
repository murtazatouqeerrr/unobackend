class GameManager {
  constructor() {
    this.rooms = new Map();
  }

  generateRoomCode() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  createRoom(playerId, playerName, avatar) {
    const roomCode = this.generateRoomCode();
    this.rooms.set(roomCode, {
      code: roomCode,
      players: [{ id: playerId, name: playerName, avatar, hand: [], calledUno: false }],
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
    room.players.push({ id: playerId, name: playerName, avatar, hand: [], calledUno: false });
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
    const card = player.hand[cardIndex];

    if (!this.isValidPlay(card, room)) {
      return { success: false, message: 'Invalid card' };
    }

    // Wild cards need color selection
    if (card.color === 'wild' && !chosenColor) {
      return { success: false, message: 'Must choose a color' };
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

    if (player.hand.length === 0) {
      room.winner = player.name;
    }

    return { success: true, game: this.getGameState(room) };
  }

  isValidPlay(card, room) {
    if (card.color === 'wild') return true;
    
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
        if (room.players.length === 2) this.nextTurn(room);
        break;
      case 'draw2':
        this.nextTurn(room);
        const nextPlayer = room.players[room.currentPlayerIndex];
        nextPlayer.hand.push(...room.deck.splice(0, 2));
        return;
      case 'draw4':
        this.nextTurn(room);
        const targetPlayer = room.players[room.currentPlayerIndex];
        targetPlayer.hand.push(...room.deck.splice(0, 4));
        return;
    }
    this.nextTurn(room);
  }

  nextTurn(room) {
    room.currentPlayerIndex = (room.currentPlayerIndex + room.direction + room.players.length) % room.players.length;
  }

  drawCard(roomCode, playerId) {
    const room = this.rooms.get(roomCode);
    const playerIndex = room.players.findIndex(p => p.id === playerId);
    
    if (playerIndex !== room.currentPlayerIndex) {
      return { success: false };
    }

    const player = room.players[playerIndex];
    if (room.deck.length === 0) {
      room.deck = room.discardPile.splice(0, room.discardPile.length - 1);
      room.deck = this.shuffleDeck(room.deck);
    }

    player.hand.push(room.deck.pop());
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
        room.players.splice(index, 1);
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

    room.players.forEach(player => {
      const gameState = this.getGameState(room, player.id);
      io.to(player.id).emit('gameUpdate', gameState);
    });
  }
}

module.exports = GameManager;
