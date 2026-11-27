module.exports = ({config}) => ({
    ...config,
    extra: {...config.extra, localCompactionDemo: process.env.EXPO_PUBLIC_COMPACTION_DEMO === "1" && process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID === "demo-budgettracker"}
});
