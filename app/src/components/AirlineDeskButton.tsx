import { Button } from "@/components/Button";
import { openAirlineDesk } from "@/navigation";

interface AirlineDeskButtonProps {
  airline: string;
}

export function AirlineDeskButton({ airline }: AirlineDeskButtonProps) {
  return <Button variant="ink" title={`Route to ${airline} desk`} icon="navigate" onPress={openAirlineDesk} />;
}
