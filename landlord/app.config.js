module.exports = ({ config }) => {
  if (process.env.RENTALOS_LAUNCHER_ICON === "winter-2027") {
    const path = "./assets/seasonal/winter-2027/";
    config = {
      ...config,
      android: {
        ...config.android,
        icon: path + "icon.png",
        adaptiveIcon: {
          foregroundImage: path + "foreground.png",
          backgroundImage: path + "background.png",
          monochromeImage: path + "monochrome.png",
          backgroundColor: "#ffaf09",
        },
      },
    };
  }
  if (process.env.EXPO_PUBLIC_DISTRIBUTION !== "play") return config;
  return {
    ...config,
    android: {
      ...config.android,
      blockedPermissions: [...(config.android.blockedPermissions || []), "android.permission.REQUEST_INSTALL_PACKAGES"],
    },
  };
};
