const users = require('../users.json');
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 's-maxage=60');
  res.status(200).json(users.map((u, i) => ({ i, name: u.name })));
};
