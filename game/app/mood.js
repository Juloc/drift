// Time of day and weather join the game (view/place/mood.js draws them): a link or a place asks for a mood, the mood changes the grip and the
// tint of the tyre smoke, and after every picture's camera is set the mood follows the car.
import { startMood, moodFrame } from '../view/place/mood.js';
import { feature, on } from './registry.js';

feature('mood', {
  attach(game) {
    startMood(game.query, { grip: game.grip, smoke: game.tintSmoke });
    on('shot', moodFrame);
  }
});
