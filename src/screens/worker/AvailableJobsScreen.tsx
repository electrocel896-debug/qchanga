import { Screen } from "@/components/ui/Screen";
import { OpenJobsList } from "@/screens/worker/OpenJobsList";

export const AvailableJobsScreen = () => {
  return (
    <Screen
      title="Changas disponibles"
      subtitle="Explora changas abiertas y envia tu postulacion."
      contentMaxWidth={860}
      compactMobile
      denseMobile
    >
      <OpenJobsList />
    </Screen>
  );
};


