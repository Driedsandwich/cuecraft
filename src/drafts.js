import catalog from '../data/categories.json' with { type: 'json' };

/**
 * @typedef {Object} DisplayTemplate
 * @property {string} caption_short Compact English caption, at most 64 characters.
 * @property {string} caption_long Expanded English caption, at most 240 characters.
 * @property {string} icon Stable icon ID such as "metal-impact".
 * @property {number} duration_seconds Display time from 0.25 to 10 seconds.
 */

const templates = new Map(catalog.map(entry => [entry.category, entry]));
const shortCaption = value => typeof value === 'string' && value.trim() && value.length <= 64;
const longCaption = value => typeof value === 'string' && value.trim() && value.length <= 240;

/**
 * A category can supply a template or inherit the matching built-in English
 * text. Custom categories need all four fields so drafts have display data.
 * @returns {Map<string, DisplayTemplate>}
 */
export function templatesFor(candidates) {
  return new Map(candidates.map(candidate => {
    const { category } = candidate;
    const base = templates.get(category);
    const template = {
      caption_short: candidate.caption_short ?? base?.caption_short,
      caption_long: candidate.caption_long ?? base?.caption_long,
      icon: candidate.icon ?? base?.icon,
      duration_seconds: candidate.duration_seconds ?? base?.duration_seconds,
    };
    if (!shortCaption(template.caption_short) || !longCaption(template.caption_long)
        || typeof template.icon !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(template.icon)
        || !Number.isFinite(template.duration_seconds)
        || template.duration_seconds < 0.25 || template.duration_seconds > 10) {
      throw new TypeError(`Invalid display template for ${category}. Give short/long captions, an icon ID and 0.25–10 seconds.`);
    }
    return [category, template];
  }));
}

export function makeDrafts(soundFile, classification, templatesByCategory) {
  const drafts = classification.category === 'unknown' ? [] : classification.top3.map(entry => {
    const { duration_seconds, ...template } = templatesByCategory.get(entry.category);
    return {
      event_id: null,
      sound_file: soundFile,
      category: entry.category,
      ...template,
      duration_ms: Math.round(duration_seconds * 1000),
      direction_source: 'none',
      confirmed_by_author: false,
      confidence: entry.confidence,
    };
  });
  return { sound_file: soundFile, ...classification, drafts };
}
