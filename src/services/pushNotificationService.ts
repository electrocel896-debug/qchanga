const expoPushEndpoint = "https://exp.host/--/api/v2/push/send";

export const pushNotificationService = {
  async registerForPushNotificationsAsync() {
    return null;
  },

  async sendPushNotification({
    pushToken,
    title,
    body,
  }: {
    pushToken: string;
    title: string;
    body: string;
  }) {
    const response = await fetch(expoPushEndpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to: pushToken,
        title,
        body,
        sound: "default",
      }),
    });

    if (!response.ok) {
      throw new Error("No se pudo enviar la push notification.");
    }

    return response.json();
  },
};
