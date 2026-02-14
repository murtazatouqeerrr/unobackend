class ChatFilter {
  constructor() {
    // List of inappropriate words/phrases to filter
    this.bannedWords = [
      'nigga', 'nigger', 'fuck', 'shit', 'bitch', 'asshole', 
      'damn', 'cunt', 'dick', 'pussy', 'cock', 'bastard'
    ];
    
    // Create regex patterns for variations (with special chars, spaces, etc)
    this.patterns = this.bannedWords.map(word => {
      const chars = word.split('').join('[*@#$!\\s]*');
      return new RegExp(chars, 'gi');
    });
  }

  containsProfanity(message) {
    const lowerMessage = message.toLowerCase();
    
    // Check exact matches
    for (const word of this.bannedWords) {
      if (lowerMessage.includes(word)) {
        return true;
      }
    }
    
    // Check pattern matches (variations)
    for (const pattern of this.patterns) {
      if (pattern.test(message)) {
        return true;
      }
    }
    
    return false;
  }

  filterMessage(message) {
    let filtered = message;
    
    // Replace banned words with asterisks
    for (const word of this.bannedWords) {
      const regex = new RegExp(word, 'gi');
      filtered = filtered.replace(regex, '*'.repeat(word.length));
    }
    
    // Replace pattern variations
    for (let i = 0; i < this.patterns.length; i++) {
      filtered = filtered.replace(this.patterns[i], '*'.repeat(this.bannedWords[i].length));
    }
    
    return filtered;
  }

  // Get warning message for player
  getWarning() {
    return 'Please keep the chat respectful. Inappropriate language is not allowed.';
  }
}

module.exports = ChatFilter;
