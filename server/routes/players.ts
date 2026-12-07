import { Router } from 'express';
import { getCatalogPlayers } from '../db/client.js';
import { isSuperstarCategoryName } from '../../shared/types.js';

export const playersRouter = Router();

// GET /api/players/search?q=&category=&excludeSuperstars=
playersRouter.get('/search', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const excludeSuperstars = req.query.excludeSuperstars === 'true' || req.query.excludeSuperstars === '1';
  let allPlayers = getCatalogPlayers();

  if (category) {
    if (isSuperstarCategoryName(category)) {
      allPlayers = allPlayers.filter((p) => p.isSuperstar);
    } else {
      allPlayers = allPlayers.filter((p) => !p.isSuperstar && (p.categoryTags || []).includes(category));
    }
  } else if (excludeSuperstars) {
    allPlayers = allPlayers.filter((p) => !p.isSuperstar);
  }

  if (!q) {
    const superstars = allPlayers.filter((p) => p.isSuperstar);
    const normals = allPlayers.filter((p) => !p.isSuperstar);
    const sorted = [...superstars, ...normals].slice(0, 30);
    return res.json({ players: sorted });
  }

  const lowerQ = q.toLowerCase();
  const matched = allPlayers.filter((p) => {
    if (p.canonicalName.toLowerCase().includes(lowerQ)) return true;
    if (p.englishName.toLowerCase().includes(lowerQ)) return true;
    if (p.aliases.some((a) => a.toLowerCase().includes(lowerQ))) return true;
    return false;
  });

  const superstars = matched.filter((p) => p.isSuperstar);
  const normals = matched.filter((p) => !p.isSuperstar);
  const sorted = [...superstars, ...normals].slice(0, 30);

  return res.json({ players: sorted });
});
