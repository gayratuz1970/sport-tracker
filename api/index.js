'use strict';

const { handleApi, ensureDbInitialized } = require('../server');

module.exports = async (req, res) => {
  await ensureDbInitialized();
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  await handleApi(req, res, url.pathname);
};
