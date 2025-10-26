// Placeholder map model - details to be defined later

function createMap(attrs = {}) {
  return Object.assign({
    name: attrs.name || 'untitled',
    description: attrs.description || '',
    createdAt: new Date(),
  }, attrs);
}

module.exports = { createMap };
