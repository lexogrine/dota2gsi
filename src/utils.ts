import type {
	AbilityRaw,
	BuildingInfo,
	CourierRaw,
	ItemRaw,
	MapRaw,
	PlayerRaw,
	DirePlayerIds,
	Dota2Raw,
	PlayerKey,
	PlayerKeys,
	RadiantPlayerIds,
	NeutralItemsRaw,
	TeamBuildingsKeys,
	TeamDraftRaw,
	MinimapPoint,
	NeutralItemsInPlayerRaw,
	NeutralItemsInPlayerTierRaw,
	NeutralItemsInPlayerTierChoicesRaw,
	TeamNeutralItemsRaw,
	TierIds
} from './dota2';
import type {
	Ability,
	AttackType,
	Building,
	BuildingType,
	Faction,
	Item,
	ItemType,
	Map,
	MapSides,
	PlayerExtension,
	Side,
	Team,
	TeamExtension,
	Wearable,
	WearableType
} from './interfaces';
import type {
	Courier,
	CourierItem,
	Dota2,
	DraftEntry,
	Hero,
	NeutralItemInTier,
	NeutralItems,
	Outposts,
	Player,
	TeamNeutralItems
} from './parsed';

type RadiantPlayers = PlayerKey<RadiantPlayerIds>;
type DirePlayers = PlayerKey<DirePlayerIds>;

type Attributes = 'abilities' | 'items' | 'wearables';

type AttributeList<T> = T extends 'abilities'
	? Ability
	: T extends 'items'
	? Item
	: T extends 'wearables'
	? Wearable
	: never;

const getPlayersAttribute = <T extends Attributes>(
	playerId: number,
	data: Dota2Raw,
	attribute: T
): AttributeList<T>[] => {
	const identifier = `player${playerId}` as PlayerKeys;

	const attributeSlots =
		data[attribute]?.team2[identifier as RadiantPlayers] || data[attribute]?.team3[identifier as DirePlayers];

	if (!attributeSlots) return [] as any[];

	const response = [];

	for (const [key, entry] of Object.entries(attributeSlots)) {
		if (!entry && entry !== 0) continue;

		const id = Number(key.replace(/([^0-9])/g, ''));

		if (isNaN(id)) continue;

		if (attribute === 'abilities') {
			const element: Ability = {
				...(entry as AbilityRaw),
				id
			};
			response.push(element);
		} else if (attribute === 'items') {
			const type = key.replace(/([0-9])/g, '') as ItemType;
			const element: Item = {
				...(entry as ItemRaw),
				type,
				id
			};
			response.push(element);
		} else if (attribute === 'wearables') {
			const type = key.replace(/([0-9])/g, '') as WearableType;
			const element: Wearable = {
				id,
				type,
				value: entry as number
			};
			response.push(element);
		}
	}

	return response as AttributeList<T>[];
};

const getPlayersCourier = (
	id: number,
	couriers: { [courierName: string]: CourierRaw },
	lastCouriers: Courier[],
	team: string
) => {
	for (const courier in couriers) {
		if (!couriers[courier]) continue;
		if (Number(couriers[courier]!.owner) === id) return parseCourier(couriers[courier]!, lastCouriers[id], team);
	}
	return undefined;
};

export const parsePlayer = (
	basePlayer: PlayerRaw,
	id: number,
	data: Dota2Raw,
	extensions: PlayerExtension[],
	lastData?: Dota2
) => {
	const extension = extensions.find(player => player.steamid === basePlayer.steamid);

	const identifier = `player${id}` as PlayerKeys;

	const targetHero =
		(data.hero.team2[identifier as RadiantPlayers] || data.hero.team3[identifier as DirePlayers] || null) as Hero | null;

	if (targetHero && targetHero.facet !== null && targetHero.facet !== undefined) {
		targetHero.facetIndex = targetHero.facet - 1;
	}
	const player: Player = {
		...basePlayer,
		id,
		hero: targetHero,
		abilities: getPlayersAttribute(id, data, 'abilities'),
		items: getPlayersAttribute(id, data, 'items'),
		wearables: getPlayersAttribute(id, data, 'wearables'),
		name: (extension && extension.name) || basePlayer.name,
		defaultName: basePlayer.name,
		country: (extension && extension.country) || null,
		avatar: (extension && extension.avatar) || null,
		extra: (extension && extension.extra) || {},
		realName: (extension && extension.realName) || null,
		courier:
			getPlayersCourier(
				id,
				data.couriers || {},
				lastData ? lastData.players.flatMap(x => (x.courier ? [x.courier] : [])) : [],
				basePlayer.team_name
			) || null,
		kill_list: []
	};

	for (const [key, value] of Object.entries(basePlayer.kill_list || {})) {
		if (!value) continue;
		const victimid = Number(key.replace(/([^0-9])/g, ''));
		const existingEntry = player.kill_list.find(killEntry => killEntry.victimid === victimid);

		if (!existingEntry) {
			player.kill_list.push({
				victimid,
				amount: value
			});
			continue;
		}
		existingEntry.amount = value;
	}

	return player;
};

export const parseTeam = (map: MapRaw, type: Faction, extension: TeamExtension | null): Team => ({
	ward_purchase_cooldown: map[type === 'dire' ? `dire_ward_purchase_cooldown` : 'radiant_ward_purchase_cooldown'],
	name: (extension && extension.name) || type.toUpperCase(),
	map_score: (extension && extension.map_score) || 0,
	extra: (extension && extension.extra) || {},
	id: (extension && extension.id) || null,
	country: (extension && extension.country) || null,
	logo: (extension && extension.logo) || null,
	short_name: (extension && extension.short_name) || null
});

export const parseMap = (
	rawMap: MapRaw,
	extensions: { dire: TeamExtension | null; radiant: TeamExtension | null }
): Map => {
	const map: Map = {
		name: rawMap.name,
		matchid: rawMap.matchid,
		game_state: rawMap.game_state,
		game_time: rawMap.game_time,
		clock_time: rawMap.clock_time,
		daytime: rawMap.daytime,
		nightstalker_night: rawMap.nightstalker_night,
		paused: rawMap.paused,
		win_team: rawMap.win_team,
		customgamename: rawMap.customgamename,
		roshan_state: rawMap.roshan_state,
		roshan_state_end_seconds: rawMap.roshan_state_end_seconds,
		radiant_win_chance: rawMap.radiant_win_chance,
		dire: parseTeam(rawMap, 'dire', extensions.dire),
		radiant: parseTeam(rawMap, 'radiant', extensions.radiant)
	};
	return map;
};

export const parseBuilding = (buildingKey: TeamBuildingsKeys, building: BuildingInfo): Building => {
	const side = buildingKey.includes('good') ? 'good' : ('bad' as Side);
	const faction = side === 'good' ? 'radiant' : ('dire' as Faction);
	let attack: AttackType = null;
	let type: BuildingType = 'tower';

	let order: number | null = null;

	if (buildingKey.includes('rax')) {
		type = 'rax';
		attack = buildingKey.includes('melee') ? 'melee' : 'range';
	} else if (buildingKey.includes('fort')) {
		type = 'fort';
	} else {
		const towerNumber = Number(buildingKey.substr(buildingKey.indexOf('tower') + 5, 1));
		if (!isNaN(towerNumber)) {
			order = towerNumber;
		}
	}

	const lastSegment = buildingKey.substring(buildingKey.lastIndexOf('_') + 1);

	const position = ['top', 'bot', 'mid'].includes(lastSegment) ? (lastSegment as MapSides) : null;

	return {
		side,
		faction,
		attack,
		type,
		position,
		number: order,
		...building
	};
};

export const parseDraft = (draft: TeamDraftRaw) => {
	const entries: DraftEntry[] = [];

	const keys = Object.keys(draft).sort();

	for (const key of keys) {
		if (key === 'home_team') continue;

		const order = Number(key.replace(/([^0-9])/g, ''));

		if (isNaN(order)) continue;

		const type = key.startsWith('pick') ? 'pick' : 'ban';

		const value = draft[key as keyof TeamDraftRaw];

		let currentEntry = entries.find(entry => entry.order === order && entry.type === type);
		if (!currentEntry) {
			currentEntry = {
				player_id: 0,
				type,
				class: '',
				order
			};
			entries.push(currentEntry);
		}
		if (key.includes('_id')) {
			currentEntry.player_id = value as number;
		} else {
			currentEntry.class = value as string;
		}
	}

	return entries;
};

export const parseCourier = (courier: CourierRaw, lastCourier?: Courier, team?: string): Courier => {
	const items = [];
	for (const item in courier.items) {
		items.push(courier.items[item]!);
	}

	let lostItems: CourierItem[] = [];
	if (!courier.alive && lastCourier) {
		if (!lastCourier.alive) {
			lostItems = lastCourier.lost_items;
		} else {
			lostItems = lastCourier.items;
		}
	}

	return {
		...courier,
		items: items.map(x => ({
			name: x.name,
			owner: Number(x.owner)
		})),
		team: team === undefined ? undefined : team === 'radiant' ? 'radiant' : 'dire',
		owner: Number(courier.owner),
		lost_items: lostItems
	};
};

export const parseOutposts = (minimap?: { [pointName: string]: MinimapPoint }): Outposts => {
	if (!minimap) return {};
	const outposts = Object.values(minimap).filter(x => x.unitname === 'npc_dota_watch_tower');
	const outsideNorth = outposts.find(x => x.ypos > 6000);
	const jungleNorth = outposts.find(x => x.ypos > 0 && x.ypos < 6000);
	const jungleSouth = outposts.find(x => x.ypos > -6000 && x.ypos < 0);
	const outsideSouth = outposts.find(x => x.ypos < -6000);

	return {
		outsideNorth: !(outsideNorth && outsideNorth.team) ? undefined : outsideNorth.team === 2 ? 'radiant' : 'dire',
		jungleNorth: !(jungleNorth && jungleNorth.team) ? undefined : jungleNorth.team === 2 ? 'radiant' : 'dire',
		jungleSouth: !(jungleSouth && jungleSouth.team) ? undefined : jungleSouth.team === 2 ? 'radiant' : 'dire',
		outsideSouth: !(outsideSouth && outsideSouth.team) ? undefined : outsideSouth.team === 2 ? 'radiant' : 'dire'
	};
};

const isTierKey = (key: string): key is `tier${TierIds}` => /^tier\d+$/.test(key);

const getSelectedChoice = (choices?: NeutralItemsInPlayerTierChoicesRaw) => {
	if (!choices) return undefined;
	return Object.values(choices).find(choice => choice?.selected && choice.item_name);
};

const parseNeutralItem = (tier: NeutralItemsInPlayerTierRaw, playerId: number): NeutralItemInTier | undefined => {
	const trinket = getSelectedChoice(tier.trinket_choices);
	if (!trinket) return undefined;

	const item: NeutralItemInTier = {
		state: 'selected',
		tier: tier.tier,
		name: trinket.item_name,
		player_id: playerId
	};
	if (trinket.item_level !== undefined) item.level = trinket.item_level;

	const enchantment = getSelectedChoice(tier.enchantment_choices);
	if (enchantment) {
		item.enchantment_name = enchantment.item_name;
		if (enchantment.item_level !== undefined) item.enchantment_level = enchantment.item_level;
	}
	return item;
};

const parseTeamNeutralItems = (team: TeamNeutralItemsRaw): TeamNeutralItems => {
	const result: TeamNeutralItems = {};
	if (team.items_found !== undefined) result.items_found = team.items_found;

	const players: { id: number; player: NeutralItemsInPlayerRaw }[] = [];
	for (const [key, player] of Object.entries(team)) {
		const match = /^player(\d+)$/.exec(key);
		if (!match || !player || typeof player !== 'object') continue;
		players.push({ id: Number(match[1]), player });
	}
	players.sort((a, b) => a.id - b.id);

	for (const [slot, { id, player }] of players.entries()) {
		for (const key of Object.keys(player)) {
			if (!isTierKey(key)) continue;
			const tier = player[key];
			if (!tier) continue;

			const items = result[key] || {};
			const item = parseNeutralItem(tier, id);
			if (item) items[`item${slot}`] = item;
			result[key] = items;
		}
	}
	return result;
};

export const parseNeutralItems = (neutralItems?: NeutralItemsRaw): NeutralItems | undefined => {
	if (!neutralItems) return undefined;

	const result: NeutralItems = {};
	for (const key of Object.keys(neutralItems)) {
		if (!isTierKey(key)) continue;
		const tier = neutralItems[key];
		if (tier) result[key] = { ...tier };
	}

	if (neutralItems.team2) result.team2 = parseTeamNeutralItems(neutralItems.team2);
	if (neutralItems.team3) result.team3 = parseTeamNeutralItems(neutralItems.team3);
	return result;
};
