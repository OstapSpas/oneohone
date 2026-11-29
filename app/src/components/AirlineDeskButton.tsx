import { Button } from "@/components/Button";
import { openAirlineDesk } from "@/navigation";
import { useT } from "@/i18n/useT";

interface AirlineDeskButtonProps {
  airline: string;
}

export function AirlineDeskButton({ airline }: AirlineDeskButtonProps) {
  const t = useT();
  return <Button variant="ink" title={t("routeToDesk", { airline })} icon="navigate" onPress={openAirlineDesk} />;
}
