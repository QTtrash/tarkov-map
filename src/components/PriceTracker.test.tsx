import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PriceTracker } from "./PriceTracker";

// Mirrors the layout of json.tarkov.dev/<mode>/{items,items_en,traders,traders_en}.
const ledx = "5c0530ee86f774697952d952";
const therapist = "54cb57776803fa99248b456e";
const exportsByFile: Record<string, unknown> = {
  items: {
    data: {
      items: {
        [ledx]: {
          id: ledx,
          name: `${ledx} Name`,
          shortName: `${ledx} ShortName`,
          width: 1,
          height: 1,
          basePrice: 1000,
          avg24hPrice: 900000,
          lastLowPrice: 880000,
          low24hPrice: 850000,
          changeLast48hPercent: 1.5,
          types: [],
          link: "https://tarkov.dev/item/ledx-skin-transilluminator",
          updated: "2026-12-07T10:00:00.000Z",
          sellToTrader: [{ trader: therapist, price: 500000, priceRUB: 500000, currency: "RUB" }],
        },
      },
    },
  },
  items_en: { data: { [`${ledx} Name`]: "LEDX Skin Transilluminator", [`${ledx} ShortName`]: "LEDX" } },
  traders: { data: { [therapist]: { id: therapist, name: `${therapist} Nickname`, normalizedName: "therapist" } } },
  traders_en: { data: { [`${therapist} Nickname`]: "Therapist" } },
};
const serveExports = vi.fn(async (url: string) => {
  const file = url.split("/").pop() ?? "";
  return new Response(JSON.stringify(exportsByFile[file]), { status: 200 });
});

describe("PriceTracker", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("asks before contacting tarkov.dev", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<PriceTracker defaultMode="pve" />);
    expect(screen.getByText("Online item prices")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("downloads the selected market once and searches it locally", async () => {
    const fetchMock = serveExports;
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    render(<PriceTracker defaultMode="pve" />);
    fireEvent.click(screen.getByRole("button", { name: "ENABLE ONLINE PRICES" }));

    await waitFor(() => expect(screen.getByText(/1 ITEMS/)).toBeInTheDocument());
    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual([
      "https://json.tarkov.dev/pve/items",
      "https://json.tarkov.dev/pve/items_en",
      "https://json.tarkov.dev/pve/traders",
      "https://json.tarkov.dev/pve/traders_en",
    ]);

    fireEvent.change(screen.getByLabelText("Search item prices"), { target: { value: "led" } });
    const row = await screen.findByRole("button", { name: /LEDX Skin Transilluminator/ });
    expect(row).toHaveTextContent("880,000 ₽");
    expect(row).toHaveTextContent("FLEA");
    fireEvent.click(row);
    expect(screen.getByText("Therapist")).toBeInTheDocument();
    expect(screen.getByText("+1.5%")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("keeps the last prices and explains when tarkov.dev is down", async () => {
    localStorage.setItem("raid-signal-online-prices", "enabled");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response('{"errors":["unavailable"]}', { status: 422 })),
    );
    render(<PriceTracker defaultMode="regular" />);
    expect(await screen.findByText(/tarkov.dev is unavailable \(HTTP 422\)/)).toBeInTheDocument();
  });

  it("explains a blocked or offline request instead of a bare network error", async () => {
    localStorage.setItem("raid-signal-online-prices", "enabled");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    // PvP has no cached snapshot here (the PvE one comes from the download test above).
    render(<PriceTracker defaultMode="regular" />);
    expect(await screen.findByText(/Can't reach tarkov.dev.*Retrying automatically/)).toBeInTheDocument();
  });
});
