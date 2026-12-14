import { Project, GameState, WeeklyFinancialReport, Buyer } from "@/engine/types";
import { StateImpact, FinancialSnapshot } from "../types/state.types";
import { RevenueProcessor } from "./finance/RevenueProcessor";
import { ExpenseProcessor } from "./finance/ExpenseProcessor";
import { InterestRateSimulator } from "./market/InterestRateSimulator";
import { formatMoney, getContractsByProjectId } from "../utils";
import { isPlayerOwner, isPlayerProject, playerProjectsList } from "../utils/ownership";

export function calculateProjectROI(project: Project): number {
  const totalCost = project.budget + (project.marketingBudget || 0);
  if (totalCost === 0) return 0;
  return project.revenue / totalCost;
}

export function calculateStudioNetWorth(state: GameState): number {
  let netWorth = state.finance.cash;

  // 1. IP Catalog Value
  state.ip.vault.forEach((asset) => {
    netWorth += asset.baseValue * asset.decayRate;
  });

  // 2. Active Projects Inventory (Work in Progress value)
  // We value "Inventory" as 50% of the budget already spent
  const wipProjects = state.entities?.projects || {};
  for (const pid in wipProjects) {
    const p = wipProjects[pid];
    if (p.state !== "released" && p.state !== "archived") {
      netWorth += p.budget * 0.5;
    }
  }

  return Math.floor(netWorth);
}

/**
 * NEW: Integrated Economic Tick using modular processors
 * Consolidates all silos (IP Dividends, Royalties, Market Rates, M&A Costs)
 */
export function generateWeeklyFinancialReport(
  state: GameState,
  pendingImpacts: StateImpact[] = []
): { report: WeeklyFinancialReport; snapshot: FinancialSnapshot } {
  const projects = playerProjectsList(state, state.entities?.projects || {});
  const studioLevel = state.studio?.level ?? 1;
  const market = state.finance.marketState || InterestRateSimulator.initialize();

  // Track causality for financial changes
  const causality: import("../types/state.types").FinancialCausalityEntry[] = [];

  // 1. Calculate Passive Income from Vault
  const passive = RevenueProcessor.calculateVaultDividends(state.ip.vault);

  // 2. Calculate Active Revenue & Royalties
  let boxOffice = 0;
  let distribution = 0;
  let merch = 0;
  let totalRoyalties = 0;

  // ⚡ The Framerate Fanatic: Refactored array .find() inside map to a Map lookup, improving performance from O(n^2) to O(n).
  const buyerMap = new Map<string, Buyer>();
  state.market?.buyers?.forEach((b) => buyerMap.set(b.id, b));

  // Genre-trend lookup map — O(1) per project instead of a .find() scan.
  // `has` guard preserves the original first-wins semantics on duplicate genres.
  const genreTrendMap = new Map<string, NonNullable<typeof state.market.trends>[number]>();
  state.market.trends?.forEach((t) => {
    if (t.genre && !genreTrendMap.has(t.genre.toLowerCase())) {
      genreTrendMap.set(t.genre.toLowerCase(), t);
    }
  });

  // ⚡ The Framerate Fanatic: iterate the maintained releasedProjectIds index
  // (covers released/post_release/archived, incl. rival-owned entries) instead
  // of scanning the whole player project list — O(released) per tick.
  const releasedIds = state.entities?.releasedProjectIds || [];
  const projectsById = state.entities?.projects || {};
  let releasedCount = 0;
  for (const pid of releasedIds) {
    const p = projectsById[pid];
    if (p && p.state === "released" && isPlayerProject(state, p)) {
      releasedCount++;
      let weeklyGross = 0;
      let trendMultiplier = 1.0;

      // Check for genre trend
      const genreTrend = p.genre ? genreTrendMap.get(p.genre.toLowerCase()) : undefined;
      if (genreTrend) {
        trendMultiplier = genreTrend.heat >= 60 ? 1.2 : genreTrend.heat <= 30 ? 0.8 : 1.0;
        if (trendMultiplier !== 1.0) {
          causality.push({
            factor: `Genre Trend: ${p.genre}`,
            effect: `${trendMultiplier > 1 ? "+" : ""}${Math.round((trendMultiplier - 1) * 100)}%`,
            magnitude: trendMultiplier - 1,
            description:
              genreTrend.heat >= 60
                ? `${p.genre} is trending hot this season`
                : `${p.genre} has gone stale in the market`,
          });
        }
      }

      // Theatrical vs Streaming
      if (p.distributionStatus === "theatrical") {
        weeklyGross =
          RevenueProcessor.calculateTheatricalDecay(p.weeklyRevenue || 0, 0.35, p.isCultClassic) *
          trendMultiplier; // The Studio Comptroller: Severely increased theatrical decay to 0.35 to accurately model modern front-loaded box office drops.
        boxOffice += weeklyGross;

        // Track theatrical decay causality
        if (p.weeksInPhase && p.weeksInPhase > 1) {
          causality.push({
            factor: `Theatrical Decay: ${p.title}`,
            effect: `-65% weekly drop`,
            magnitude: -0.65,
            description: "Front-loaded box office drops significantly after opening week",
          });
        }
      } else if (p.distributionStatus === "streaming") {
        const platform = p.buyerId ? buyerMap.get(p.buyerId) : undefined;
        if (platform) {
          weeklyGross = RevenueProcessor.calculateStreamingRevenue(p, platform);
          distribution += weeklyGross;

          // Track platform causality
          causality.push({
            factor: `Streaming Platform: ${platform.name}`,
            effect: `${platform.archetype} revenue model`,
            magnitude: 0,
            description: `Revenue calculated based on ${platform.name}'s subscriber base and content library quality`,
          });
        }
      }

      // Base Merch
      const franchise = p.franchiseId ? state.ip.franchises[p.franchiseId] : null;
      const weeklyMerch = RevenueProcessor.calculateMerchRevenue(
        p.buzz,
        franchise?.relevanceScore || 0
      );
      merch += weeklyMerch;

      if (franchise && franchise.relevanceScore > 50) {
        causality.push({
          factor: `Franchise Synergy: ${franchise.name}`,
          effect: `+${franchise.relevanceScore}% merch boost`,
          magnitude: franchise.relevanceScore / 100,
          description: `The ${franchise.name} franchise drives strong merchandising revenue`,
        });
      }

      // Deduct Talent Royalties (Net Points Logic)
      const projectContracts = getContractsByProjectId(
        state.entities?.contractsByProjectId,
        state.entities?.contracts || {},
        p.id
      );
      totalRoyalties += RevenueProcessor.calculateNetPointsRoyalty(
        p,
        weeklyGross + weeklyMerch,
        projectContracts
      );
    }
  }

  // 3. Calculate Operational Expenses
  const production = ExpenseProcessor.calculateProductionBurn(projects);
  const marketing = ExpenseProcessor.calculateMarketingBurn(projects);
  const overhead = ExpenseProcessor.calculateStudioBurn(
    studioLevel,
    projects.length - releasedCount
  );

  // 4. Calculate Interest (Debt or Savings)
  const isDebt = state.finance.cash < 0;
  const interest = isDebt
    ? ExpenseProcessor.calculateDebtInterest(state.finance.cash, market.debtRate)
    : -ExpenseProcessor.calculateSavingsYield(state.finance.cash, market.savingsYield); // Negative expense = income

  // Track interest causality
  if (interest !== 0) {
    causality.push({
      factor: isDebt ? "Debt Interest" : "Savings Yield",
      effect: isDebt
        ? `-${formatMoney(Math.abs(interest))}`
        : `+${formatMoney(Math.abs(interest))}`,
      magnitude: isDebt ? -1 : 1,
      description: isDebt
        ? `Interest on debt at ${(market.debtRate * 100).toFixed(1)}% annual rate`
        : `Yield on cash reserves at ${(market.savingsYield * 100).toFixed(1)}% annual rate`,
    });
  }

  // 5. Consolidated One-off Impacts (Awards, Festivals, Acquisitions)
  let otherRevenue = 0;
  let otherExpenses = 0;

  pendingImpacts.forEach((impact) => {
    if (impact.type === "FINANCE_TRANSACTION" && impact.payload) {
      const { amount, targetId } = impact.payload as { amount?: number; targetId?: string };
      // Rival-targeted transactions settle on rival books — only un-targeted or
      // player-targeted transactions belong in the player's weekly report.
      const isPlayerTarget =
        !targetId ||
        targetId === "player" ||
        targetId === "PLAYER" ||
        isPlayerOwner(state, targetId);
      if (!isPlayerTarget) return;
      const value = amount || 0;
      if (value > 0) otherRevenue += value;
      else otherExpenses += Math.abs(value);
    } else if (impact.cashChange) {
      const change = impact.cashChange as number;
      if (change > 0) otherRevenue += change;
      else otherExpenses += Math.abs(change);
    }
  });

  const totalRevenue = boxOffice + distribution + merch + passive + otherRevenue;
  const totalExpenses =
    production +
    marketing +
    overhead +
    totalRoyalties +
    (interest > 0 ? interest : 0) +
    otherExpenses;
  const netProfit = totalRevenue - totalExpenses;

  const report: WeeklyFinancialReport = {
    week: state.week,
    year: Math.floor((state.week - 1) / 52) + 1,
    startingCash: state.finance.cash,
    revenue: {
      boxOffice,
      distribution,
      other: merch + passive + otherRevenue,
    },
    expenses: {
      production,
      marketing,
      overhead: overhead + (interest > 0 ? interest : 0) + otherExpenses + totalRoyalties,
    },
    endingCash: state.finance.cash + netProfit,
    netProfit,
  };

  const snapshot: FinancialSnapshot = {
    week: state.week,
    revenue: {
      theatrical: boxOffice,
      streaming: distribution,
      merch: merch,
      passive: passive + otherRevenue,
    },
    expenses: {
      production,
      burn: overhead,
      marketing,
      royalties: totalRoyalties,
      interest: interest,
    },
    net: netProfit,
    cash: state.finance.cash + netProfit,
    causality,
  };

  return { report, snapshot };
}

// Legacy wrappers updated to use new processors
export function calculateWeeklyCosts(projects: Project[]): number {
  const production = ExpenseProcessor.calculateProductionBurn(projects);
  const marketing = ExpenseProcessor.calculateMarketingBurn(projects);
  let unreleasedCount = 0;
  for (const p of projects) {
    if (p.state !== "released") unreleasedCount++;
  }
  const overhead = ExpenseProcessor.calculateStudioBurn(1, unreleasedCount);
  return production + marketing + overhead;
}

export function calculateWeeklyRevenue(
  projects: Project[],
  buyers: Buyer[] = [],
  _legacyContext?: unknown
): number {
  let boxOffice = 0;
  let distribution = 0;

  // ⚡ The Framerate Fanatic: Refactored array .find() inside map to a Map lookup, improving performance from O(n^2) to O(n).
  const buyerMap = new Map<string, Buyer>();
  buyers?.forEach((b) => buyerMap.set(b.id, b));

  for (const p of projects) {
    if (p.state === "released") {
      if (p.distributionStatus === "theatrical") {
        boxOffice += RevenueProcessor.calculateTheatricalDecay(
          p.weeklyRevenue || 0,
          0.35,
          p.isCultClassic
        ); // The Studio Comptroller: Severely increased theatrical decay to 0.35 to accurately model modern front-loaded box office drops.
      } else if (p.distributionStatus === "streaming") {
        const platform = p.buyerId ? buyerMap.get(p.buyerId) : undefined;
        if (platform) {
          distribution += RevenueProcessor.calculateStreamingRevenue(p, platform);
        }
      }
    }
  }

  return boxOffice + distribution;
}

export function generateCashflowForecast(
  state: GameState,
  weeks: number = 12
): { week: number; projected: number }[] {
  const projects = playerProjectsList(state, state.entities?.projects || {});
  const weeklyCosts = calculateWeeklyCosts(projects);
  const weeklyRevenue = calculateWeeklyRevenue(projects, state.market.buyers);
  const netPerWeek = weeklyRevenue - weeklyCosts;

  const forecast: { week: number; projected: number }[] = [];
  let runningCash = state.finance.cash;
  for (let i = 1; i <= weeks; i++) {
    runningCash += netPerWeek;
    forecast.push({ week: state.week + i, projected: runningCash });
  }
  return forecast;
}
