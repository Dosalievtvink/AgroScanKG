import { z } from "zod";
import type { Role } from "./types";

export const recommendationPriorities = ["low", "normal", "high"] as const;
export const recommendationInput = z.object({
  conclusion: z.string().trim().max(2000),
  problems: z.string().trim().max(2000),
  actions: z.string().trim().max(3000),
  priority: z.enum(recommendationPriorities),
});
export type RecommendationInput = z.infer<typeof recommendationInput>;
export type Recommendation = RecommendationInput & {
  approvedAt: string;
  approvedByRole: Role;
  approvedById?: string;
  reviewIds: string[];
};
export type FieldRecommendations = {
  organizationId: string;
  fieldId: string;
  draft?: RecommendationInput;
  approved?: Recommendation;
};

export function sameRecommendationSources(left: string[], right: string[]) {
  const ids = new Set(right);
  return left.length === ids.size && left.every((id) => ids.has(id));
}
