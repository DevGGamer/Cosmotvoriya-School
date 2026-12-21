import api from "@/api";

export interface ShopItem {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  cost: number;
  stock: number | null;
  /** A planet look: unlocked on purchase. */
  planetSkin?: string | null;
  active: boolean;
  order: number;
}
export interface ShopItemAdmin extends ShopItem {
  redeemedCount: number;
}
export type RedemptionStatus = "PENDING" | "FULFILLED" | "CANCELLED";
export const REDEMPTION_LABELS: Record<RedemptionStatus, string> = {
  PENDING: "Ожидает выдачи",
  FULFILLED: "Выдано",
  CANCELLED: "Отменено",
};
export interface Redemption {
  id: string;
  itemId: string | null;
  itemName: string;
  cost: number;
  status: RedemptionStatus;
  createdAt: string;
}
export interface RedemptionAdmin extends Redemption {
  user: { name: string; surname: string; login: string };
}

export const fetchShop = () => api.get<ShopItem[]>("/api/shop").then((r) => r.data);
export const redeem = (id: string) =>
  api.post<{ ok: boolean; coins: number; planetSkin?: string }>(`/api/shop/redeem/${id}`).then((r) => r.data);
export const fetchMyRedemptions = () => api.get<Redemption[]>("/api/shop/my-redemptions").then((r) => r.data);

// admin
export interface ShopItemPayload {
  name: string;
  description?: string;
  icon?: string;
  cost: number;
  stock?: number | null;
  active?: boolean;
  order?: number;
}
export const fetchShopItemsAdmin = () => api.get<ShopItemAdmin[]>("/api/shop/items").then((r) => r.data);
export const createShopItem = (data: ShopItemPayload) => api.post("/api/shop/items", data).then((r) => r.data);
export const updateShopItem = (id: string, data: ShopItemPayload) =>
  api.put(`/api/shop/items/${id}`, data).then((r) => r.data);
export const deleteShopItem = (id: string) => api.delete(`/api/shop/items/${id}`).then((r) => r.data);
export const fetchRedemptionsAdmin = () => api.get<RedemptionAdmin[]>("/api/shop/redemptions").then((r) => r.data);
export const setRedemptionStatus = (id: string, status: RedemptionStatus) =>
  api.patch(`/api/shop/redemptions/${id}`, { status }).then((r) => r.data);
