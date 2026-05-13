import { ClientStackScreenProps } from "@/types/navigation";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { PlaceholderBlock } from "@/screens/shared/PlaceholderBlock";

type Props = ClientStackScreenProps<"SelectWorker">;

export const SelectWorkerScreen = ({ route, navigation }: Props) => {
  return (
    <Screen title="Elegir changero" subtitle="Una changa solo puede tener un changero seleccionado.">
      <PlaceholderBlock
        title="Confirmacion"
        description="Esta pantalla ejecutara la asignacion y rechazara el resto de postulaciones."
      />
      <Button title="Confirmar seleccion" />
    </Screen>
  );
};


