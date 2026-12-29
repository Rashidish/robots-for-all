// Every world and season the service can replay, and every Try it it can check, bundled into the
// Worker. A test checks these lists match content/worlds, content/seasons and the Machines topics'
// try-it.json files, so a new one can't be missed.

import w_art_floor from '../../../content/worlds/art-floor.json';
import w_box_and_back from '../../../content/worlds/box-and-back.json';
import w_bump_maze from '../../../content/worlds/bump-maze.json';
import w_dark_tunnel from '../../../content/worlds/dark-tunnel.json';
import w_follow_the_line from '../../../content/worlds/follow-the-line.json';
import w_grid_delivery from '../../../content/worlds/grid-delivery.json';
import w_grid_map from '../../../content/worlds/grid-map.json';
import w_line_junction from '../../../content/worlds/line-junction.json';
import w_line_maze from '../../../content/worlds/line-maze.json';
import w_open_floor from '../../../content/worlds/open-floor.json';
import w_rhino_patrol from '../../../content/worlds/rhino-patrol.json';
import w_rhino_patrol_junior from '../../../content/worlds/rhino-patrol-junior.json';
import w_rhino_patrol_senior from '../../../content/worlds/rhino-patrol-senior.json';
import w_simple_maze from '../../../content/worlds/simple-maze.json';
import w_twisty_line from '../../../content/worlds/twisty-line.json';
import w_waterhole_corner from '../../../content/worlds/waterhole-corner.json';
import w_waterhole_corner_wide from '../../../content/worlds/waterhole-corner-wide.json';
import w_waterhole_gate from '../../../content/worlds/waterhole-gate.json';
import w_waterhole_gate_wide from '../../../content/worlds/waterhole-gate-wide.json';
import w_waterhole_nest from '../../../content/worlds/waterhole-nest.json';
import w_waterhole_nest_wide from '../../../content/worlds/waterhole-nest-wide.json';
import w_waterhole_square from '../../../content/worlds/waterhole-square.json';
import w_waterhole_square_wide from '../../../content/worlds/waterhole-square-wide.json';
import w_waterhole_there_and_back from '../../../content/worlds/waterhole-there-and-back.json';
import w_waterhole_there_and_back_wide from '../../../content/worlds/waterhole-there-and-back-wide.json';
import w_waterhole_triangle from '../../../content/worlds/waterhole-triangle.json';
import w_waterhole_triangle_wide from '../../../content/worlds/waterhole-triangle-wide.json';
import w_waterhole_zigzag from '../../../content/worlds/waterhole-zigzag.json';
import w_waterhole_zigzag_wide from '../../../content/worlds/waterhole-zigzag-wide.json';
import w_waterhole_stones from '../../../content/worlds/waterhole-stones.json';
import w_waterhole_stones_wide from '../../../content/worlds/waterhole-stones-wide.json';
import w_waterhole_shade from '../../../content/worlds/waterhole-shade.json';
import w_waterhole_shade_wide from '../../../content/worlds/waterhole-shade-wide.json';
import w_waterhole_s_bend from '../../../content/worlds/waterhole-s-bend.json';
import w_waterhole_s_bend_wide from '../../../content/worlds/waterhole-s-bend-wide.json';
import w_waterhole_u_turn from '../../../content/worlds/waterhole-u-turn.json';
import w_waterhole_u_turn_wide from '../../../content/worlds/waterhole-u-turn-wide.json';
import w_waterhole_big_square from '../../../content/worlds/waterhole-big-square.json';
import w_waterhole_big_square_wide from '../../../content/worlds/waterhole-big-square-wide.json';
import w_waterhole_stairs from '../../../content/worlds/waterhole-stairs.json';
import w_waterhole_stairs_wide from '../../../content/worlds/waterhole-stairs-wide.json';
import w_waterhole_pond from '../../../content/worlds/waterhole-pond.json';
import w_waterhole_pond_wide from '../../../content/worlds/waterhole-pond-wide.json';
import w_waterhole_finale from '../../../content/worlds/waterhole-finale.json';
import w_waterhole_finale_wide from '../../../content/worlds/waterhole-finale-wide.json';
import w_reserve_fence from '../../../content/worlds/reserve-fence.json';
import w_reserve_fence_wide from '../../../content/worlds/reserve-fence-wide.json';
import w_reserve_road from '../../../content/worlds/reserve-road.json';
import w_reserve_road_wide from '../../../content/worlds/reserve-road-wide.json';
import w_reserve_corners from '../../../content/worlds/reserve-corners.json';
import w_reserve_corners_wide from '../../../content/worlds/reserve-corners-wide.json';
import w_reserve_track from '../../../content/worlds/reserve-track.json';
import w_reserve_track_wide from '../../../content/worlds/reserve-track-wide.json';
import w_reserve_posts from '../../../content/worlds/reserve-posts.json';
import w_reserve_posts_wide from '../../../content/worlds/reserve-posts-wide.json';
import w_reserve_tracker from '../../../content/worlds/reserve-tracker.json';
import w_reserve_tracker_wide from '../../../content/worlds/reserve-tracker-wide.json';
import w_reserve_camp from '../../../content/worlds/reserve-camp.json';
import w_reserve_camp_wide from '../../../content/worlds/reserve-camp-wide.json';
import w_reserve_right from '../../../content/worlds/reserve-right.json';
import w_reserve_right_wide from '../../../content/worlds/reserve-right-wide.json';
import w_reserve_roads from '../../../content/worlds/reserve-roads.json';
import w_reserve_roads_wide from '../../../content/worlds/reserve-roads-wide.json';
import w_reserve_counter from '../../../content/worlds/reserve-counter.json';
import w_reserve_counter_wide from '../../../content/worlds/reserve-counter-wide.json';
import w_reserve_box from '../../../content/worlds/reserve-box.json';
import w_reserve_box_wide from '../../../content/worlds/reserve-box-wide.json';
import w_reserve_fence_track from '../../../content/worlds/reserve-fence-track.json';
import w_reserve_fence_track_wide from '../../../content/worlds/reserve-fence-track-wide.json';
import w_reserve_zigzag from '../../../content/worlds/reserve-zigzag.json';
import w_reserve_zigzag_wide from '../../../content/worlds/reserve-zigzag-wide.json';
import w_reserve_patrol from '../../../content/worlds/reserve-patrol.json';
import w_reserve_patrol_wide from '../../../content/worlds/reserve-patrol-wide.json';
import w_reserve_round from '../../../content/worlds/reserve-round.json';
import w_reserve_round_wide from '../../../content/worlds/reserve-round-wide.json';
import w_reserve_round_hills from '../../../content/worlds/reserve-round-hills.json';
import w_night_fence from '../../../content/worlds/night-fence.json';
import w_night_fence_wide from '../../../content/worlds/night-fence-wide.json';
import w_night_road from '../../../content/worlds/night-road.json';
import w_night_road_wide from '../../../content/worlds/night-road-wide.json';
import w_night_roads from '../../../content/worlds/night-roads.json';
import w_night_roads_wide from '../../../content/worlds/night-roads-wide.json';
import w_night_corners from '../../../content/worlds/night-corners.json';
import w_night_corners_wide from '../../../content/worlds/night-corners-wide.json';
import w_night_track from '../../../content/worlds/night-track.json';
import w_night_track_wide from '../../../content/worlds/night-track-wide.json';
import w_night_tracker from '../../../content/worlds/night-tracker.json';
import w_night_tracker_wide from '../../../content/worlds/night-tracker-wide.json';
import w_night_posts from '../../../content/worlds/night-posts.json';
import w_night_posts_wide from '../../../content/worlds/night-posts-wide.json';
import w_night_camp from '../../../content/worlds/night-camp.json';
import w_night_camp_wide from '../../../content/worlds/night-camp-wide.json';
import w_night_right from '../../../content/worlds/night-right.json';
import w_night_right_wide from '../../../content/worlds/night-right-wide.json';
import w_night_counter from '../../../content/worlds/night-counter.json';
import w_night_counter_wide from '../../../content/worlds/night-counter-wide.json';
import w_night_zigzag from '../../../content/worlds/night-zigzag.json';
import w_night_zigzag_wide from '../../../content/worlds/night-zigzag-wide.json';
import w_night_box from '../../../content/worlds/night-box.json';
import w_night_box_wide from '../../../content/worlds/night-box-wide.json';
import w_night_fence_track from '../../../content/worlds/night-fence-track.json';
import w_night_fence_track_wide from '../../../content/worlds/night-fence-track-wide.json';
import w_night_patrol from '../../../content/worlds/night-patrol.json';
import w_night_patrol_wide from '../../../content/worlds/night-patrol-wide.json';
import w_night_round from '../../../content/worlds/night-round.json';
import w_night_round_wide from '../../../content/worlds/night-round-wide.json';
import w_night_round_hills from '../../../content/worlds/night-round-hills.json';
import w_maze_at_dawn from '../../../content/worlds/maze-at-dawn.json';
import w_maze_at_dusk from '../../../content/worlds/maze-at-dusk.json';
import w_maze_by_moonlight from '../../../content/worlds/maze-by-moonlight.json';
import w_maze_in_the_dark from '../../../content/worlds/maze-in-the-dark.json';
import w_maze_at_midnight from '../../../content/worlds/maze-at-midnight.json';
import w_maze_before_sunrise from '../../../content/worlds/maze-before-sunrise.json';
import w_posts_by_the_river from '../../../content/worlds/posts-by-the-river.json';
import w_posts_by_the_dam from '../../../content/worlds/posts-by-the-dam.json';
import w_posts_by_the_hill from '../../../content/worlds/posts-by-the-hill.json';
import w_six_posts_at_dawn from '../../../content/worlds/six-posts-at-dawn.json';
import w_six_posts_at_noon from '../../../content/worlds/six-posts-at-noon.json';
import w_six_posts_at_dusk from '../../../content/worlds/six-posts-at-dusk.json';
import w_seven_posts_by_the_fire from '../../../content/worlds/seven-posts-by-the-fire.json';
import w_seven_posts_by_the_baobab from '../../../content/worlds/seven-posts-by-the-baobab.json';
import w_seven_posts_by_the_gate from '../../../content/worlds/seven-posts-by-the-gate.json';
import w_torch_at_the_river from '../../../content/worlds/torch-at-the-river.json';
import w_torch_at_the_dam from '../../../content/worlds/torch-at-the-dam.json';
import w_torch_at_the_hill from '../../../content/worlds/torch-at-the-hill.json';
import s_rhino_patrol from '../../../content/seasons/rhino-patrol.json';
import t_bearing from '../../../content/machines/bearing/try-it.json';
import t_bushing from '../../../content/machines/bushing/try-it.json';
import t_cam from '../../../content/machines/cam/try-it.json';
import t_collar from '../../../content/machines/collar/try-it.json';
import t_crank from '../../../content/machines/crank/try-it.json';
import t_damper from '../../../content/machines/damper/try-it.json';
import t_flywheel from '../../../content/machines/flywheel/try-it.json';
import t_gear_train from '../../../content/machines/gear-train/try-it.json';
import t_geneva_wheel from '../../../content/machines/geneva-wheel/try-it.json';
import t_lever from '../../../content/machines/lever/try-it.json';
import t_linkage from '../../../content/machines/linkage/try-it.json';
import t_pin_and_key from '../../../content/machines/pin-and-key/try-it.json';
import t_pulley from '../../../content/machines/pulley/try-it.json';
import t_ratchet from '../../../content/machines/ratchet/try-it.json';
import t_rack_and_pinion from '../../../content/machines/rack-and-pinion/try-it.json';
import t_ring_gear from '../../../content/machines/ring-gear/try-it.json';
import t_scissor_lift from '../../../content/machines/scissor-lift/try-it.json';
import t_spring from '../../../content/machines/spring/try-it.json';
import t_threaded_fastener from '../../../content/machines/threaded-fastener/try-it.json';
import t_thrust_washer from '../../../content/machines/thrust-washer/try-it.json';
import t_universal_joint from '../../../content/machines/universal-joint/try-it.json';
import t_wheel_and_axle from '../../../content/machines/wheel-and-axle/try-it.json';
import t_worm_gear from '../../../content/machines/worm-gear/try-it.json';

export const WORLD_SPECS: Record<string, unknown> = {
  'art-floor': w_art_floor,
  'box-and-back': w_box_and_back,
  'bump-maze': w_bump_maze,
  'dark-tunnel': w_dark_tunnel,
  'follow-the-line': w_follow_the_line,
  'grid-delivery': w_grid_delivery,
  'grid-map': w_grid_map,
  'line-junction': w_line_junction,
  'line-maze': w_line_maze,
  'open-floor': w_open_floor,
  'rhino-patrol': w_rhino_patrol,
  'rhino-patrol-junior': w_rhino_patrol_junior,
  'rhino-patrol-senior': w_rhino_patrol_senior,
  'simple-maze': w_simple_maze,
  'twisty-line': w_twisty_line,
  'waterhole-corner': w_waterhole_corner,
  'waterhole-corner-wide': w_waterhole_corner_wide,
  'waterhole-gate': w_waterhole_gate,
  'waterhole-gate-wide': w_waterhole_gate_wide,
  'waterhole-nest': w_waterhole_nest,
  'waterhole-nest-wide': w_waterhole_nest_wide,
  'waterhole-square': w_waterhole_square,
  'waterhole-square-wide': w_waterhole_square_wide,
  'waterhole-there-and-back': w_waterhole_there_and_back,
  'waterhole-there-and-back-wide': w_waterhole_there_and_back_wide,
  'waterhole-triangle': w_waterhole_triangle,
  'waterhole-triangle-wide': w_waterhole_triangle_wide,
  'waterhole-zigzag': w_waterhole_zigzag,
  'waterhole-zigzag-wide': w_waterhole_zigzag_wide,
  'waterhole-stones': w_waterhole_stones,
  'waterhole-stones-wide': w_waterhole_stones_wide,
  'waterhole-shade': w_waterhole_shade,
  'waterhole-shade-wide': w_waterhole_shade_wide,
  'waterhole-s-bend': w_waterhole_s_bend,
  'waterhole-s-bend-wide': w_waterhole_s_bend_wide,
  'waterhole-u-turn': w_waterhole_u_turn,
  'waterhole-u-turn-wide': w_waterhole_u_turn_wide,
  'waterhole-big-square': w_waterhole_big_square,
  'waterhole-big-square-wide': w_waterhole_big_square_wide,
  'waterhole-stairs': w_waterhole_stairs,
  'waterhole-stairs-wide': w_waterhole_stairs_wide,
  'waterhole-pond': w_waterhole_pond,
  'waterhole-pond-wide': w_waterhole_pond_wide,
  'waterhole-finale': w_waterhole_finale,
  'waterhole-finale-wide': w_waterhole_finale_wide,
  'reserve-fence': w_reserve_fence,
  'reserve-fence-wide': w_reserve_fence_wide,
  'reserve-road': w_reserve_road,
  'reserve-road-wide': w_reserve_road_wide,
  'reserve-corners': w_reserve_corners,
  'reserve-corners-wide': w_reserve_corners_wide,
  'reserve-track': w_reserve_track,
  'reserve-track-wide': w_reserve_track_wide,
  'reserve-posts': w_reserve_posts,
  'reserve-posts-wide': w_reserve_posts_wide,
  'reserve-tracker': w_reserve_tracker,
  'reserve-tracker-wide': w_reserve_tracker_wide,
  'reserve-camp': w_reserve_camp,
  'reserve-camp-wide': w_reserve_camp_wide,
  'reserve-right': w_reserve_right,
  'reserve-right-wide': w_reserve_right_wide,
  'reserve-roads': w_reserve_roads,
  'reserve-roads-wide': w_reserve_roads_wide,
  'reserve-counter': w_reserve_counter,
  'reserve-counter-wide': w_reserve_counter_wide,
  'reserve-box': w_reserve_box,
  'reserve-box-wide': w_reserve_box_wide,
  'reserve-fence-track': w_reserve_fence_track,
  'reserve-fence-track-wide': w_reserve_fence_track_wide,
  'reserve-zigzag': w_reserve_zigzag,
  'reserve-zigzag-wide': w_reserve_zigzag_wide,
  'reserve-patrol': w_reserve_patrol,
  'reserve-patrol-wide': w_reserve_patrol_wide,
  'reserve-round': w_reserve_round,
  'reserve-round-wide': w_reserve_round_wide,
  'reserve-round-hills': w_reserve_round_hills,
  'night-fence': w_night_fence,
  'night-fence-wide': w_night_fence_wide,
  'night-road': w_night_road,
  'night-road-wide': w_night_road_wide,
  'night-roads': w_night_roads,
  'night-roads-wide': w_night_roads_wide,
  'night-corners': w_night_corners,
  'night-corners-wide': w_night_corners_wide,
  'night-track': w_night_track,
  'night-track-wide': w_night_track_wide,
  'night-tracker': w_night_tracker,
  'night-tracker-wide': w_night_tracker_wide,
  'night-posts': w_night_posts,
  'night-posts-wide': w_night_posts_wide,
  'night-camp': w_night_camp,
  'night-camp-wide': w_night_camp_wide,
  'night-right': w_night_right,
  'night-right-wide': w_night_right_wide,
  'night-counter': w_night_counter,
  'night-counter-wide': w_night_counter_wide,
  'night-zigzag': w_night_zigzag,
  'night-zigzag-wide': w_night_zigzag_wide,
  'night-box': w_night_box,
  'night-box-wide': w_night_box_wide,
  'night-fence-track': w_night_fence_track,
  'night-fence-track-wide': w_night_fence_track_wide,
  'night-patrol': w_night_patrol,
  'night-patrol-wide': w_night_patrol_wide,
  'night-round': w_night_round,
  'night-round-wide': w_night_round_wide,
  'night-round-hills': w_night_round_hills,
  'maze-at-dawn': w_maze_at_dawn,
  'maze-at-dusk': w_maze_at_dusk,
  'maze-by-moonlight': w_maze_by_moonlight,
  'maze-in-the-dark': w_maze_in_the_dark,
  'maze-at-midnight': w_maze_at_midnight,
  'maze-before-sunrise': w_maze_before_sunrise,
  'posts-by-the-river': w_posts_by_the_river,
  'posts-by-the-dam': w_posts_by_the_dam,
  'posts-by-the-hill': w_posts_by_the_hill,
  'six-posts-at-dawn': w_six_posts_at_dawn,
  'six-posts-at-noon': w_six_posts_at_noon,
  'six-posts-at-dusk': w_six_posts_at_dusk,
  'seven-posts-by-the-fire': w_seven_posts_by_the_fire,
  'seven-posts-by-the-baobab': w_seven_posts_by_the_baobab,
  'seven-posts-by-the-gate': w_seven_posts_by_the_gate,
  'torch-at-the-river': w_torch_at_the_river,
  'torch-at-the-dam': w_torch_at_the_dam,
  'torch-at-the-hill': w_torch_at_the_hill
};

export const SEASON_SPECS: Record<string, unknown> = {
  'rhino-patrol': s_rhino_patrol
};

/** Every Machines topic's Try it, for Try it rounds (machines spec TI-14, TI-c2d). */
export const TRYIT_SPECS: Record<string, unknown> = {
  bearing: t_bearing,
  bushing: t_bushing,
  cam: t_cam,
  collar: t_collar,
  crank: t_crank,
  damper: t_damper,
  flywheel: t_flywheel,
  'gear-train': t_gear_train,
  'geneva-wheel': t_geneva_wheel,
  lever: t_lever,
  linkage: t_linkage,
  'pin-and-key': t_pin_and_key,
  pulley: t_pulley,
  'rack-and-pinion': t_rack_and_pinion,
  ratchet: t_ratchet,
  'ring-gear': t_ring_gear,
  'scissor-lift': t_scissor_lift,
  spring: t_spring,
  'threaded-fastener': t_threaded_fastener,
  'thrust-washer': t_thrust_washer,
  'universal-joint': t_universal_joint,
  'wheel-and-axle': t_wheel_and_axle,
  'worm-gear': t_worm_gear
};
