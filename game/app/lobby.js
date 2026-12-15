// The lobby panel joins the game (ui/lobby.js): public or private, at every place; it moves the link between the places' worlds.
import { attach } from '../ui/lobby.js';
import { feature } from './registry.js';

feature('lobby', { join: (game) => attach({ de: game.de, link: game.online.link, query: game.query }) });
