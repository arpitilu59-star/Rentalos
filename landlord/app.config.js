module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_DISTRIBUTION !== "play") return config;
  return {
    ...config,
    android: {
      ...config.android,
      blockedPermissions: [...(config.android.blockedPermissions || []), "android.permission.REQUEST_INSTALL_PACKAGES"],
    },
  };
};
