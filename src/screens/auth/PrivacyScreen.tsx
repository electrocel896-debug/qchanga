import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";

const sections = [
  {
    title: "Introducción",
    intro:
      "Q´CHANGA recopila y utiliza ciertos datos para permitir el funcionamiento de la plataforma, mejorar la seguridad, verificar identidades y conectar solicitantes con changadores.",
    body:
      "El registro, el inicio de sesión o el uso de la app implica la aceptación de esta Política de Privacidad. Si el usuario no está de acuerdo, deberá abstenerse de utilizar la plataforma.",
  },
  {
    title: "Datos recopilados",
    intro: "Q´CHANGA puede recopilar, según el uso de la app y los permisos otorgados, los siguientes datos:",
    items: [
      "Nombre y apellido",
      "Teléfono y email",
      "Ubicación aproximada o GPS",
      "DNI y datos de identificación",
      "Selfie o fotografía de verificación",
      "Fotos cargadas por el usuario",
      "Mensajes, chats, publicaciones y postulaciones",
      "Datos técnicos del dispositivo",
      "Preferencias y permisos de notificaciones",
      "Registros de actividad dentro de la app",
    ],
  },
  {
    title: "Finalidad del uso de datos",
    intro: "Los datos se utilizan para:",
    items: [
      "Permitir el funcionamiento de la plataforma",
      "Crear y administrar cuentas de usuario",
      "Publicar changas, mostrar postulaciones y habilitar chats",
      "Verificar identidad y prevenir perfiles falsos",
      "Prevenir fraude, abuso o uso indebido",
      "Mejorar la seguridad y moderar contenido",
      "Brindar soporte técnico y atención al usuario",
      "Analizar y mejorar el servicio",
    ],
  },
  {
    title: "Verificación de identidad",
    intro:
      "El DNI, las imágenes del documento y la selfie de verificación se utilizan únicamente para validación de identidad, seguridad y prevención de fraude.",
    body:
      "Q´CHANGA puede utilizar sistemas automáticos y proveedores externos de verificación. Las verificaciones sospechosas, incompletas o inconsistentes pueden ser rechazadas, limitadas o revisadas nuevamente.",
  },
  {
    title: "Ubicación y GPS",
    intro:
      "La app puede utilizar GPS o ubicación aproximada para mostrar changas cercanas, ordenar oportunidades y mejorar la experiencia.",
    body:
      "La ubicación exacta no se publica públicamente de forma abierta. Q´CHANGA no garantiza precisión absoluta de coordenadas, direcciones o distancias mostradas.",
  },
  {
    title: "Chats y moderación",
    intro:
      "Los mensajes, chats, publicaciones y perfiles pueden ser moderados de forma automática o manual para prevenir abuso, fraude, spam, amenazas, acoso, discriminación o contenido inapropiado.",
    body:
      "Las conductas abusivas, sospechosas o contrarias a los Términos y Condiciones pueden generar advertencias, limitaciones, suspensión o eliminación de la cuenta.",
  },
  {
    title: "Conservación de datos",
    intro:
      "Q´CHANGA conserva datos mientras sean necesarios para operar la plataforma, cumplir finalidades legítimas, brindar soporte o proteger la seguridad de la comunidad.",
    body:
      "Algunos datos pueden conservarse temporalmente por seguridad, auditoría, prevención de fraude, resolución de reclamos o requerimientos legales.",
  },
  {
    title: "Eliminación de cuenta",
    intro:
      "El usuario puede solicitar la eliminación de su cuenta mediante las funciones o canales disponibles.",
    body:
      "La eliminación puede cerrar o limitar el acceso al perfil, pero parte de la información podrá mantenerse temporalmente por motivos legales, antifraude, seguridad, auditoría o prevención de abuso.",
  },
  {
    title: "Seguridad",
    intro:
      "Q´CHANGA implementa medidas razonables de seguridad técnica, operativa y organizativa para proteger los datos y reducir riesgos.",
    body:
      "Sin embargo, ningún sistema es completamente invulnerable. Q´CHANGA no puede garantizar protección absoluta contra hackeos, filtraciones, fallas externas o accesos ilegales fuera de su control razonable.",
  },
  {
    title: "Futuras funciones de pago",
    intro:
      "Q´CHANGA podría incorporar pagos digitales, integraciones financieras, billeteras, comisiones u otras funciones relacionadas con pagos en futuras versiones.",
    body:
      "En ese caso, podrán solicitarse datos adicionales y aplicarse condiciones específicas vinculadas con seguridad, cumplimiento normativo y operación de pagos.",
  },
  {
    title: "Menores de edad",
    intro: "Q´CHANGA no está orientada a menores de edad.",
    body:
      "La plataforma está pensada para usuarios con capacidad suficiente para registrarse, aceptar condiciones y asumir responsabilidades dentro de la app.",
  },
  {
    title: "Cambios en la política",
    intro:
      "Q´CHANGA podrá actualizar esta Política de Privacidad para reflejar cambios legales, técnicos, operativos o nuevas funciones de la app.",
    body:
      "El uso continuo de la plataforma luego de una actualización implica aceptación de la política vigente.",
  },
  {
    title: "Contacto y soporte",
    intro:
      "Q´CHANGA podrá ofrecer canales de soporte para consultas de privacidad, eliminación de cuenta, datos personales, reportes de abuso o problemas técnicos.",
    body:
      "Canal editable de soporte: soporte@qchanga.app. Este contacto podrá actualizarse dentro de la app o en el sitio oficial de Q´CHANGA.",
  },
  {
    title: "Aceptación",
    intro:
      "Registrarse, iniciar sesión, marcar casillas de aceptación o utilizar Q´CHANGA implica aceptar esta Política de Privacidad.",
    body:
      "Esta política debe leerse junto con los Términos y Condiciones de Q´CHANGA, manteniendo siempre la identidad de la app como plataforma intermediaria de changas, sin relación laboral entre Q´CHANGA y los usuarios.",
  },
];

export const PrivacyScreen = () => {
  return (
    <Screen title="Política de Privacidad" subtitle="Q´CHANGA" scrollable={false}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {sections.map((section) => (
          <Card key={section.title}>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              {section.intro ? <Text style={styles.text}>{section.intro}</Text> : null}
              {section.body ? <Text style={styles.text}>{section.body}</Text> : null}
              {section.items?.map((item) => (
                <Text key={item} style={styles.item}>
                  • {item}
                </Text>
              ))}
            </View>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  text: {
    color: colors.text,
    lineHeight: 21,
  },
  item: {
    color: colors.mutedText,
    lineHeight: 21,
  },
});
