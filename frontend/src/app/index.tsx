/**
 * Temporary entry: hands off to the map route until Frontend 1 lands the
 * onboarding/flight shell. Frontend 1 owns this file from integration on.
 */
import { Redirect } from "expo-router";

export default function Index() {
  return <Redirect href="/map" />;
}
