require('./env');
const { createApp } = require('../../app');
// Default express-session MemoryStore: fine for tests only.
module.exports = () => createApp({ logRequests: false });
