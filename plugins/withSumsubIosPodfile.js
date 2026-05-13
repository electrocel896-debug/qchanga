const { withPodfile } = require("@expo/config-plugins");

const SUMSUB_SPECS_SOURCE = "source 'https://github.com/SumSubstance/Specs.git'";

const withSumsubIosPodfile = (config) =>
  withPodfile(config, (podfileConfig) => {
    const contents = podfileConfig.modResults.contents;

    if (!contents.includes(SUMSUB_SPECS_SOURCE)) {
      const cocoapodsSource = /source 'https:\/\/cdn\.cocoapods\.org\/'\n/;

      podfileConfig.modResults.contents = cocoapodsSource.test(contents)
        ? contents.replace(cocoapodsSource, (match) => `${match}${SUMSUB_SPECS_SOURCE}\n`)
        : `${SUMSUB_SPECS_SOURCE}\n${contents}`;
    }

    return podfileConfig;
  });

module.exports = withSumsubIosPodfile;
