import { useQuery } from "@tanstack/react-query";
import { fetchPublicLanding, type LandingContent } from "@/api/cms";

/** Shared, cached public landing content (`{ key: content }` map). */
export function useLandingContent() {
  return useQuery<LandingContent>({
    queryKey: ["public-landing"],
    queryFn: fetchPublicLanding,
    staleTime: 60_000,
    retry: false,
  });
}
