// Vehicles the player can drive: size, handling, camera and voice of each one. The bodies are the detailed traffic models (vehicleModels.js).
import { S } from '../core/i18n.js';

// L, W: footprint used for collisions (m); H height; wb wheelbase; vmax m/s; acc, brake m/s2; lock: steering angle at standstill (rad)
// wheels [z, radius, centre height if it is not the radius]: the first one steers; eye [towards the driver's side, up, forward]
// view: 'car' = the drawn car interior, 'cab' = dashboard and seats only, 'ride' = the rider's own eyes; voice [base Hz, loudness], null = silent
const V = (id, group, name, o) => ({ id, group, name, acc: 8.6, brake: 16.5, lock: 0.58, color: [0.9, 0.91, 0.92], ...o });
export const DRIVE_GROUPS = [
  { id: 'car', name: () => S('轿车和 SUV', 'Cars', '乗用車') },
  { id: 'two', name: () => S('两轮和三轮', 'Two and three wheels', '二輪・三輪') },
  { id: 'van', name: () => S('面包车和小货车', 'Vans', 'バン・小型トラック') },
  { id: 'svc', name: () => S('公共服务', 'Public service', '公共サービス') },
  { id: 'big', name: () => S('大车', 'Large vehicles', '大型車') },
];
export const DRIVE_VEHICLES = [
  V('sedan', 'car', () => S('轿车', 'Sedan', 'セダン'), { L: 4.7, W: 1.84, H: 1.55, wb: 2.84, vmax: 22, wheels: [[1.5, 0.35], [-1.34, 0.34]], eye: [0.4, 1.18, -0.14], view: 'car', voice: [46, 1] }),
  V('kei', 'car', () => S('小型车', 'Small car', '軽自動車'), { L: 3.4, W: 1.55, H: 1.44, wb: 2.18, vmax: 19, acc: 7.4, wheels: [[1.02, 0.3], [-1.16, 0.29]], eye: [0.34, 1.23, -0.1], view: 'car', voice: [58, 0.9] }),
  V('suv', 'car', () => S('SUV', 'SUV', 'SUV'), { L: 4.89, W: 1.95, H: 1.86, wb: 2.92, vmax: 22, wheels: [[1.46, 0.4], [-1.46, 0.4]], eye: [0.42, 1.39, -0.15], view: 'car', voice: [42, 1.1] }),
  V('suvEv', 'car', () => S('电动 SUV', 'Electric SUV', '電動SUV'), { L: 4.89, W: 1.95, H: 1.76, wb: 3.04, vmax: 23, acc: 10, wheels: [[1.52, 0.43], [-1.52, 0.43]], eye: [0.42, 1.39, -0.15], view: 'car', voice: [120, 0.35], color: [0.55, 0.62, 0.7] }),
  V('ebike', 'two', () => S('电动车', 'E-scooter', '電動スクーター'), { L: 1.89, W: 0.7, H: 1.81, wb: 1.32, vmax: 12, acc: 5, brake: 9, lean: 1, wheels: [[0.72, 0.23], [-0.6, 0.22]], eye: [0, 1.6, -0.14], view: 'ride', voice: [150, 0.3], color: [0.95, 0.72, 0.1] }),
  V('courier', 'two', () => S('外卖车', 'Delivery scooter', '配達スクーター'), { L: 1.9, W: 0.7, H: 1.82, wb: 1.32, vmax: 14, acc: 5.4, brake: 9, lean: 1, wheels: [[0.72, 0.23], [-0.6, 0.22]], eye: [0, 1.6, -0.14], view: 'ride', voice: [90, 0.6], color: [0.96, 0.7, 0.06] }),
  V('cityBike', 'two', () => S('自行车', 'City bicycle', '自転車'), { L: 1.71, W: 0.62, H: 1.88, wb: 1.05, vmax: 6, acc: 2.6, brake: 6, lean: 1, wheels: [[0.52, 0.32], [-0.54, 0.32]], eye: [0, 1.7, -0.06], view: 'ride', voice: null, color: [0.3, 0.66, 0.56] }),
  V('roadBike', 'two', () => S('公路自行车', 'Road bicycle', 'ロードバイク'), { L: 1.71, W: 0.56, H: 1.59, wb: 1.02, vmax: 10, acc: 3.2, brake: 7, lean: 1, wheels: [[0.5, 0.33], [-0.52, 0.33]], eye: [0, 1.4, 0.4], view: 'ride', voice: null, color: [0.8, 0.1, 0.12] }),
  V('trike', 'two', () => S('三轮货车', 'Cargo trike', '三輪トラック'), { L: 2.6, W: 1.14, H: 1.65, wb: 1.89, vmax: 11, acc: 4.4, brake: 9, wheels: [[0.96, 0.33], [-0.93, 0.29, 0.34]], eye: [0, 1.5, -0.16], view: 'ride', voice: [74, 0.9], color: [0.16, 0.4, 0.8] }),
  V('mpv', 'van', () => S('商务车', 'MPV', 'ミニバン'), { L: 4.9, W: 2.0, H: 2.12, wb: 3.3, vmax: 21, wheels: [[1.64, 0.4], [-1.66, 0.4]], eye: [0.42, 1.52, 0.75], view: 'cab', voice: [120, 0.35], color: [0.22, 0.25, 0.3] }),
  V('cargoVan', 'van', () => S('小货厢车', 'Cargo van', '小型バン'), { L: 4.9, W: 2.1, H: 2.45, wb: 3.14, vmax: 19, acc: 7, wheels: [[1.5, 0.41], [-1.64, 0.41]], eye: [0.42, 1.68, 0.5], view: 'cab', voice: [44, 1.1] }),
  V('parcel', 'van', () => S('快递车', 'Delivery van', '宅配車'), { L: 5.39, W: 2.1, H: 2.89, wb: 3.64, vmax: 17, acc: 6, wheels: [[1.9, 0.38], [-1.74, 0.38]], eye: [0.46, 1.72, 0.95], view: 'cab', voice: [110, 0.4], color: [0.1, 0.42, 0.62] }),
  V('miniTruck', 'van', () => S('小货车', 'Light truck', '軽トラック'), { L: 5.04, W: 1.95, H: 2.53, wb: 2.72, vmax: 17, acc: 5.6, wheels: [[1.36, 0.4], [-1.36, 0.4]], eye: [0.42, 1.78, 1.3], view: 'cab', voice: [40, 1.2] }),
  V('boxTruck', 'big', () => S('厢式货车', 'Box truck', '箱型トラック'), { L: 7, W: 2.35, H: 3.29, wb: 4.0, vmax: 16, acc: 4.4, brake: 12, lock: 0.78, wheels: [[2.5, 0.44], [-1.5, 0.44]], eye: [0.55, 1.98, 2.05], view: 'cab', voice: [34, 1.4], color: [0.16, 0.36, 0.66] }),
  V('drinkTruck', 'big', () => S('饮料车', 'Drinks truck', '飲料トラック'), { L: 7, W: 2.4, H: 3.52, wb: 4.2, vmax: 16, acc: 4.4, brake: 12, wheels: [[2.16, 0.48], [-2.04, 0.48]], eye: [0.55, 2.1, 2.45], view: 'cab', voice: [34, 1.4], color: [0.72, 0.1, 0.12] }),
  V('bus', 'big', () => S('公交车', 'City bus', '路線バス'), { L: 10.5, W: 2.5, H: 3.13, wb: 5.08, vmax: 15, acc: 3.6, brake: 10, lock: 0.7, wheels: [[2.72, 0.42], [-2.36, 0.42]], eye: [0.7, 2.0, 4.2], view: 'cab', voice: [30, 1.5] }),
  V('garbage', 'big', () => S('环卫车', 'Garbage truck', 'ごみ収集車'), { L: 7.35, W: 2.5, H: 3.56, wb: 3.5, vmax: 14, acc: 3.8, brake: 11, lock: 0.78, wheels: [[2.6, 0.55], [-0.25, 0.55], [-1.5, 0.55]], eye: [0.6, 2.35, 2.6], view: 'cab', voice: [31, 1.5], color: [0.12, 0.42, 0.24] }),
  V('sweeper', 'big', () => S('清扫车', 'Street sweeper', '清掃車'), { L: 5.95, W: 2.3, H: 3.0, wb: 2.56, vmax: 10, acc: 3.6, brake: 10, wheels: [[1.08, 0.37], [-1.48, 0.37]], eye: [0.5, 1.95, 1.25], view: 'cab', voice: [36, 1.3], color: [0.1, 0.55, 0.28] }),
  V('semi', 'big', () => S('集装箱车', 'Container truck', 'コンテナ車'), { L: 12.25, W: 2.5, H: 3.45, wb: 7.4, vmax: 15, acc: 3, brake: 9, lock: 0.75, wheels: [[5.02, 0.49], [1.0, 0.49], [-4.88, 0.43]], eye: [0.6, 2.4, 4.9], view: 'cab', voice: [27, 1.7], color: [0.2, 0.36, 0.62] }),
  V('coach', 'big', () => S('旅游大巴', 'Coach', '観光バス'), { L: 11.5, W: 2.5, H: 4.01, wb: 5.77, vmax: 18, acc: 3.4, brake: 10, lock: 0.72, wheels: [[3.1, 0.6], [-2.68, 0.6]], eye: [0.7, 2.25, 4.8], view: 'cab', voice: [28, 1.5] }),
  V('police', 'svc', () => S('警车', 'Police car', 'パトカー'), { L: 4.8, W: 1.85, H: 1.82, wb: 2.78, vmax: 26, acc: 10, wheels: [[1.48, 0.37], [-1.3, 0.37]], eye: [0.4, 1.2, -0.1], view: 'car', voice: [44, 1.1] }),
  V('ambulance', 'svc', () => S('救护车', 'Ambulance', '救急車'), { L: 5.2, W: 2.3, H: 2.88, wb: 3.15, vmax: 21, acc: 6.6, wheels: [[1.73, 0.44], [-1.42, 0.44]], eye: [0.48, 1.72, 0.9], view: 'cab', voice: [40, 1.2] }),
  V('fireEngine', 'svc', () => S('消防车', 'Fire engine', '消防車'), { L: 8.6, W: 2.6, H: 3.8, wb: 4.35, vmax: 18, acc: 4.2, brake: 12, wheels: [[2.24, 0.6], [-2.1, 0.6]], eye: [0.6, 2.35, 2.9], view: 'cab', voice: [30, 1.5] }),
  V('forklift', 'svc', () => S('叉车', 'Forklift', 'フォークリフト'), { L: 3.4, W: 1.3, H: 2.54, wb: 1.48, vmax: 5, acc: 2.6, brake: 8, lock: 0.95, wheels: [[0.14, 0.29], [-1.34, 0.27]], eye: [0, 1.75, -0.75], view: 'ride', voice: [66, 0.8], color: [0.75, 0.3, 0.07] }),
];
export const driveVehicle = (id) => DRIVE_VEHICLES.find((v) => v.id === id) || DRIVE_VEHICLES[0];
/** too long for a parking bay: such vehicles start on the road and are taken away instead of being parked */
export const isLarge = (v) => v.L > 5.5;
export const DRIVE_COLORS = [[0.9, 0.91, 0.92], [0.55, 0.58, 0.62], [0.05, 0.06, 0.08], [0.6, 0.07, 0.09], [0.08, 0.2, 0.5], [0.1, 0.38, 0.22], [0.93, 0.66, 0.08], [0.85, 0.33, 0.08]];
