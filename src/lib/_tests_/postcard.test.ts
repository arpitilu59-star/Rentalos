import { describe, expect, it, vi } from "vitest";
import { loadPostcard } from "../city-listing.server";

const mock = vi.hoisted(() => ({ range: vi.fn(), rpc: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: mock.rpc,
    from: () => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      or() {
        return this;
      },
      order() {
        return this;
      },
      range: mock.range,
    }),
  }),
}));
function row(id: number, locality: string | null, occupied = 0) {
  return {
    id: String(id),
    capacity: 3,
    occupied_count: occupied,
    properties: { city: "Jaipur", myr_city: null, locality, address: "Private address" },
  };
}
describe("City postcard", () => {
  it("keeps missing totals distinct from a published zero", async () => {
    mock.rpc
      .mockResolvedValueOnce({ error: true })
      .mockResolvedValue({ data: [{ city_name: "Jaipur", room_count: 3 }] });
    await expect(loadPostcard("jaipur")).rejects.toThrow("availability");
    expect(await loadPostcard("delhi")).toEqual({ count: 0, areas: [] });
    expect(mock.range).not.toHaveBeenCalled();
  });
  it("counts each available room once across pages and omits addresses", async () => {
    mock.range
      .mockResolvedValueOnce({
        data: [row(1, "Gopalpura"), row(1, "Gopalpura"), row(2, "Full", 3)],
      })
      .mockResolvedValueOnce({ data: [row(3, "Mansarovar"), row(4, "mansarovar")] });
    expect(await loadPostcard("jaipur")).toEqual({ count: 3, areas: ["Mansarovar", "Gopalpura"] });
    expect(mock.range).toHaveBeenLastCalledWith(3, 502);
  });
  it("withholds a partial locality breakdown while retaining the aggregate", async () => {
    mock.range.mockResolvedValueOnce({ data: [row(1, "Gopalpura"), row(3, null)] });
    expect(await loadPostcard("jaipur")).toEqual({ count: 3, areas: [] });
  });
});
