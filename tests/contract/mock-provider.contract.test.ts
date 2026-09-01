import { MockTradeDataProvider } from "@/lib/trade-data/providers/mock";
import { BUYERS, SUPPLIERS } from "@/lib/trade-data/providers/mock/dataset";
import { runProviderContract } from "./run-provider-contract";

/**
 * The mock provider must satisfy the complete generic contract. It is the
 * reference implementation: anything the suite asserts here is what a mapped
 * Volza or TradeAtlas adapter will be held to.
 */
runProviderContract("mock", () => new MockTradeDataProvider(), {
  sampleCompanyId: BUYERS[0].id,
  sampleSupplierId: SUPPLIERS[0].id,
  sampleQuery: "otomotiv",
});
