/**
 * Planet looks («виды планет»). A course planet and every student project planet is drawn
 * as a voxel planet of one of these types; the colours are chosen separately and work with
 * any type. The renderer lives in frontend/src/components/space/VoxelPlanet.tsx and the
 * labels in frontend/src/lib/planetSkins.ts — keep the keys in step.
 *
 * Free types are open to every student. The others are unlocked per student (UserPlanetSkin):
 * bought in the coin shop (ShopItem.planetSkin) or awarded with an achievement
 * (Achievement.planetSkin). A methodologist may give a course any type.
 */
export const PLANET_SKINS = ['classic', 'ringed', 'ice', 'gas', 'moon', 'lava', 'crystal', 'cube'] as const;
export type PlanetSkin = (typeof PLANET_SKINS)[number];

export const FREE_PLANET_SKINS: readonly PlanetSkin[] = ['classic', 'ringed', 'ice', 'gas'];

/**
 * The student's own system («Моя система») has a star in the middle and a backdrop. Their
 * looks are fixed presets — no colour editing — and only the first of each is free; the rest
 * come from the shop or achievements, exactly like locked planet types. Same UserPlanetSkin
 * table and the same ShopItem.planetSkin / Achievement.planetSkin field, so the keys of all
 * three lists must stay distinct.
 */
export const STAR_STYLES = ['star', 'star-red', 'star-blue', 'star-white', 'star-violet'] as const;
export const BACKDROPS = ['bg-space', 'bg-nebula', 'bg-aurora', 'bg-deep', 'bg-galaxy'] as const;
export type StarStyle = (typeof STAR_STYLES)[number];
export type Backdrop = (typeof BACKDROPS)[number];

/** Everything a shop item or an achievement may unlock. */
export const REWARD_SKINS = [...PLANET_SKINS, ...STAR_STYLES, ...BACKDROPS] as const;

const FREE = new Set<string>([...FREE_PLANET_SKINS, 'star', 'bg-space']);
export const isFreeSkin = (s: string) => FREE.has(s);
