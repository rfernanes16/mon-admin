import { describe, expect, it } from "vitest";
import { listSubscriptions } from "../subscriptions";
import type { Contract, Transaction } from "../types";
import { isoDate } from "../format";
import { makeSnapshot, tx } from "./fixtures";

/** Débit le 15 de chacun des `n` derniers mois complets (le plus ancien d'abord) ; `amounts` du plus ancien au plus récent. */
function monthly(description: string, amounts: number[], extra: Partial<Transaction> = {}): Transaction[] {
  const now = new Date();
  return amounts.map((a, i) => tx(isoDate(new Date(now.getFullYear(), now.getMonth() - (amounts.length - i), 15)), -a, description, extra));
}
const contract = (over: Partial<Contract> = {}): Contract => ({
  id: "c1",
  name: "Swisscom Mobile",
  kind: "abonnement",
  provider: "Swisscom",
  amount: 154,
  frequency: "mensuel",
  start_date: "2024-01-30",
  end_date: null,
  notice_period_days: null,
  category_id: null,
  notes: null,
  active: true,
  ...over,
});

describe("listSubscriptions", () => {
  it("rend une liste vide sans données", () => {
    expect(listSubscriptions(makeSnapshot())).toEqual([]);
  });

  it("ne répète pas un débit déjà suivi comme contrat", () => {
    const s = makeSnapshot({ contracts: [contract()], transactions: monthly("SWISSCOM (SCHWEIZ) AG", [154, 154, 154, 154]) });
    const list = listSubscriptions(s);
    expect(list).toHaveLength(1);
    expect(list[0].source).toBe("contrat");
    expect(list[0].monthly).toBe(154);
  });

  it("signale un abonnement repéré sur le relevé mais pas suivi", () => {
    const [n] = listSubscriptions(makeSnapshot({ transactions: monthly("NETFLIX.COM", [17.9, 17.9, 17.9, 17.9]) }));
    expect(n.source).toBe("releve");
    expect(n.group).toBe("abonnement");
    expect(n.flags).toContain("non-suivi");
    expect(n.monthly).toBeCloseTo(17.9, 6);
  });

  it("signale une hausse de prix", () => {
    const [sp] = listSubscriptions(makeSnapshot({ transactions: monthly("SPOTIFY", [12.9, 12.9, 12.9, 15.9]) }));
    expect(sp.flags).toContain("hausse");
  });

  it("signale deux services de streaming vidéo comme doublon, pas la musique", () => {
    const s = makeSnapshot({ transactions: [...monthly("NETFLIX.COM", [17.9, 17.9, 17.9]), ...monthly("DISNEY PLUS", [12.9, 12.9, 12.9]), ...monthly("SPOTIFY", [12.9, 12.9, 12.9])] });
    const byLabel = (k: string) => listSubscriptions(s).find((x) => x.key.includes(k))!;
    expect(byLabel("netflix").flags).toContain("doublon");
    expect(byLabel("disney").flags).toContain("doublon");
    expect(byLabel("spotify").flags).not.toContain("doublon");
  });

  it("signale le même abonnement payé depuis deux comptes", () => {
    const s = makeSnapshot({ transactions: [...monthly("APPLE.COM/BILL", [9.9, 9.9, 9.9]), ...monthly("APPLE.COM/BILL", [9.9, 9.9, 9.9], { account_id: "acc2" })] });
    expect(listSubscriptions(s)[0].flags).toContain("doublon");
  });

  it("ramène un contrat annuel au mois", () => {
    const [c] = listSubscriptions(makeSnapshot({ contracts: [contract({ kind: "assurance", name: "RC ménage", provider: "Mobilière", amount: 600, frequency: "annuel" })] }));
    expect(c.monthly).toBe(50);
    expect(c.yearly).toBe(600);
    expect(c.group).toBe("assurance");
  });

  it("calcule la date limite de résiliation", () => {
    const [c] = listSubscriptions(makeSnapshot({ contracts: [contract({ end_date: "2027-03-31", notice_period_days: 90 })] }));
    expect(c.noticeDate).toBe("2026-12-31");
  });

  it("trie du plus cher au moins cher", () => {
    const s = makeSnapshot({ contracts: [contract({ id: "a", name: "Petit", provider: "Petit", amount: 10 }), contract({ id: "b", name: "Gros", provider: "Gros", amount: 90 })] });
    expect(listSubscriptions(s).map((x) => x.label)).toEqual(["Gros", "Petit"]);
  });
});

describe("correctifs de la revue", () => {
  const now = new Date();
  const d = (m: number, day: number) => isoDate(new Date(now.getFullYear(), now.getMonth() - m, day));
  it("deux factures Swisscom le même mois ne sont ni une hausse ni un doublon", () => {
    const t: Transaction[] = [];
    for (const m of [4, 3, 2, 1]) t.push(tx(d(m, 5), -45, "SWISSCOM (SCHWEIZ) AG"), tx(d(m, 20), -80, "SWISSCOM (SCHWEIZ) AG"));
    const [x] = listSubscriptions(makeSnapshot({ transactions: t }));
    expect(x.flags).not.toContain("hausse");
    expect(x.flags).not.toContain("doublon");
  });
  it("un opérateur mobile et un fournisseur internet ne sont pas un doublon", () => {
    const s = makeSnapshot({ transactions: [...monthly("SALT MOBILE SA", [29.9, 29.9, 29.9]), ...monthly("INIT7 AG", [64.5, 64.5, 64.5])] });
    for (const x of listSubscriptions(s)) expect(x.flags).not.toContain("doublon");
  });
  it("un débit suivi comme contrat de type autre n'apparaît qu'une fois", () => {
    const s = makeSnapshot({
      contracts: [contract({ name: "Loyer", provider: "Regie Dupont", kind: "bail", amount: 1650 })],
      transactions: monthly("REGIE DUPONT SA", [1650, 1650, 1650]),
    });
    const list = listSubscriptions(s);
    expect(list).toHaveLength(1);
    expect(list[0].source).toBe("contrat");
    expect(list[0].group).toBe("autre");
  });
});

describe("clé commune avec la détection", () => {
  it("une hausse est vue même si le mois est dans le libellé", () => {
    const now = new Date();
    const M = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
    const t = [100, 100, 100, 130].map((a, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (4 - i), 3);
      return tx(isoDate(d), -a, `Loyer ${M[d.getMonth()]} Régie X`);
    });
    expect(listSubscriptions(makeSnapshot({ transactions: t }))[0].flags).toContain("hausse");
  });
});
