// Simple user model helper for hackathon
// Fields: username, email, password, maxscore, points

function createUser({ username, email, password, maxscore = 0, points = 0 } = {}) {
  return {
    username,
    email,
    password,
    maxscore,
    points,
    createdAt: new Date(),
  };
}

module.exports = { createUser };
