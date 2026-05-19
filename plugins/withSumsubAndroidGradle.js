const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withProjectBuildGradle,
  withSettingsGradle,
} = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const SUMSUB_MAVEN_REPOSITORY = 'maven { url "https://maven.sumsub.com/repository/maven-public/" }';
const SUMSUB_PACKAGING_EXCLUDE = 'resources.excludes += "META-INF/versions/9/OSGI-INF/MANIFEST.MF"';
const MLKIT_DEPENDENCIES_META_DATA = "com.google.mlkit.vision.DEPENDENCIES";
const MLKIT_DEPENDENCIES_VALUE = "face,barcode_ui";
const SUMSUB_PREVIEW_LAYOUT = `<?xml version="1.0" encoding="utf-8"?>
<androidx.coordinatorlayout.widget.CoordinatorLayout xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    xmlns:tools="http://schemas.android.com/tools"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:fitsSystemWindows="true">

    <com.sumsub.sns.core.widget.SNSBackgroundView
        android:layout_width="match_parent"
        android:layout_height="match_parent">

        <androidx.constraintlayout.widget.ConstraintLayout
            android:id="@+id/sns_preview_content"
            android:layout_width="match_parent"
            android:layout_height="match_parent">

            <androidx.constraintlayout.widget.Group
                android:id="@+id/sns_content"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                app:constraint_referenced_ids="sns_photos,
                sns_title,sns_subtitle,sns_primary_button,sns_secondary_button,
                sns_powered,sns_rotate_cw,sns_rotate_ccw,sns_content_icon" />

            <androidx.constraintlayout.widget.Group
                android:id="@+id/sns_below_image_content"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                app:constraint_referenced_ids="sns_photos,
                sns_title,sns_subtitle,sns_primary_button,sns_secondary_button,
                sns_powered,sns_content_icon" />

            <androidx.constraintlayout.widget.Guideline
                android:id="@+id/sns_guideline_start"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:orientation="vertical"
                app:layout_constraintGuide_begin="@dimen/sns_margin_medium" />

            <androidx.constraintlayout.widget.Guideline
                android:id="@+id/sns_guideline_end"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:orientation="vertical"
                app:layout_constraintGuide_end="@dimen/sns_margin_medium" />

            <FrameLayout
                android:id="@+id/sns_form_placeholder"
                android:layout_width="0dp"
                android:layout_height="0dp"
                android:visibility="gone"
                app:layout_constraintBottom_toTopOf="@id/sns_primary_button"
                app:layout_constraintEnd_toEndOf="@id/sns_guideline_end"
                app:layout_constraintStart_toStartOf="@id/sns_guideline_start"
                app:layout_constraintTop_toBottomOf="@id/sns_toolbar" />

            <androidx.viewpager2.widget.ViewPager2
                android:id="@+id/sns_photos"
                android:layout_width="match_parent"
                android:layout_height="0dp"
                android:layout_marginBottom="@dimen/sns_margin_medium"
                app:layout_constraintBottom_toTopOf="@id/sns_rotation_buttons"
                app:layout_constraintEnd_toEndOf="@id/sns_guideline_end"
                app:layout_constraintStart_toStartOf="@id/sns_guideline_start"
                app:layout_constraintTop_toBottomOf="@id/sns_toolbar" />

            <androidx.constraintlayout.widget.Barrier
                android:id="@+id/sns_rotation_buttons"
                android:layout_width="1dp"
                android:layout_height="1dp"
                app:barrierDirection="top"
                app:constraint_referenced_ids="sns_rotate_ccw,sns_rotate_cw" />

            <com.sumsub.sns.core.widget.SNSImageButton
                android:id="@+id/sns_rotate_cw"
                android:layout_width="@dimen/sns_min_button_size"
                android:layout_height="@dimen/sns_min_button_size"
                android:scaleType="center"
                android:visibility="invisible"
                app:layout_constraintBottom_toTopOf="@id/sns_title"
                app:layout_constraintStart_toStartOf="@id/sns_guideline_start"
                app:srcCompat="@drawable/sns_ic_rotate_cw" />

            <com.sumsub.sns.core.widget.SNSImageButton
                android:id="@+id/sns_rotate_ccw"
                android:layout_width="@dimen/sns_min_button_size"
                android:layout_height="@dimen/sns_min_button_size"
                android:scaleType="center"
                android:visibility="invisible"
                app:layout_constraintBottom_toTopOf="@id/sns_title"
                app:layout_constraintEnd_toEndOf="@id/sns_guideline_end"
                app:srcCompat="@drawable/sns_ic_rotate_ccw" />

            <com.sumsub.sns.core.widget.SNSH2TextView
                android:id="@+id/sns_iddoc"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_marginTop="@dimen/sns_margin_medium"
                android:gravity="center"
                app:layout_constraintEnd_toEndOf="@id/sns_guideline_end"
                app:layout_constraintStart_toStartOf="@id/sns_guideline_start"
                app:layout_constraintTop_toBottomOf="@id/sns_photos" />

            <com.sumsub.sns.core.widget.SNSH2TextView
                android:id="@+id/sns_title"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_marginBottom="@dimen/sns_margin_small"
                android:gravity="center"
                app:layout_constraintBottom_toTopOf="@id/sns_subtitle"
                app:layout_constraintEnd_toEndOf="@id/sns_guideline_end"
                app:layout_constraintStart_toStartOf="@id/sns_guideline_start"
                tools:text="Some title" />

            <com.google.android.material.progressindicator.LinearProgressIndicator
                android:id="@+id/sns_upload_progress"
                android:layout_width="0dp"
                android:layout_height="@dimen/sns_margin_small"
                android:layout_marginStart="@dimen/sns_margin_large"
                android:layout_marginTop="@dimen/sns_margin_medium_plus"
                android:layout_marginEnd="@dimen/sns_margin_large"
                android:layout_marginBottom="@dimen/sns_margin_medium_plus"
                android:max="100"
                android:progress="0"
                android:visibility="gone"
                app:layout_constraintBottom_toTopOf="@id/sns_primary_button"
                app:layout_constraintEnd_toEndOf="@id/sns_guideline_end"
                app:layout_constraintStart_toStartOf="@id/sns_guideline_start"
                app:layout_constraintTop_toBottomOf="@id/sns_title"
                tools:visibility="visible" />

            <com.sumsub.sns.core.widget.SNSSubtitle2TextView
                android:id="@+id/sns_subtitle"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_marginBottom="@dimen/sns_margin_medium_plus"
                android:gravity="center"
                app:layout_constraintBottom_toTopOf="@id/sns_primary_button"
                app:layout_constraintEnd_toEndOf="@id/sns_guideline_end"
                app:layout_constraintStart_toEndOf="@id/sns_content_icon" />

            <com.sumsub.sns.core.widget.SNSImageView
                android:id="@+id/sns_content_icon"
                android:layout_width="wrap_content"
                android:layout_height="wrap_content"
                android:layout_marginEnd="@dimen/sns_margin_small"
                android:layout_marginBottom="@dimen/sns_margin_medium"
                android:contentDescription="@null"
                app:layout_constraintEnd_toStartOf="@+id/sns_subtitle"
                app:layout_constraintStart_toStartOf="@id/sns_guideline_start"
                app:layout_constraintTop_toTopOf="@id/sns_subtitle"
                app:tint="?sns_colorOnPending" />

            <com.sumsub.sns.core.widget.SNSPrimaryButton
                android:id="@+id/sns_primary_button"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                app:layout_goneMarginBottom="@dimen/sns_margin_medium"
                app:layout_constraintBottom_toTopOf="@id/sns_secondary_button"
                app:layout_constraintEnd_toEndOf="@id/sns_guideline_end"
                app:layout_constraintStart_toStartOf="@id/sns_guideline_start" />

            <com.sumsub.sns.core.widget.SNSSecondaryButton
                android:id="@+id/sns_secondary_button"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_marginBottom="@dimen/sns_margin_medium"
                app:layout_constraintBottom_toTopOf="@id/sns_powered"
                app:layout_constraintEnd_toEndOf="@id/sns_guideline_end"
                app:layout_constraintStart_toStartOf="@id/sns_guideline_start" />

            <com.sumsub.sns.core.widget.SNSToolbarView
                android:id="@id/sns_toolbar"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                app:layout_constraintTop_toTopOf="parent" />

            <include
                layout="@layout/sns_layout_powered"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_marginBottom="@dimen/sns_margin_medium"
                app:layout_constraintBottom_toBottomOf="parent"
                app:layout_constraintEnd_toEndOf="@id/sns_guideline_end"
                app:layout_constraintStart_toStartOf="@id/sns_guideline_start" />

        </androidx.constraintlayout.widget.ConstraintLayout>
    </com.sumsub.sns.core.widget.SNSBackgroundView>

    <include
        android:id="@+id/sns_warning"
        layout="@layout/sns_iddoc_warning_bottom_sheet"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        app:layout_behavior="@string/bottom_sheet_behavior" />

</androidx.coordinatorlayout.widget.CoordinatorLayout>
`;

const addSumsubRepositoryToRepositoriesBlock = (contents) => {
  if (contents.includes("maven.sumsub.com/repository/maven-public")) {
    return contents;
  }

  return contents.replace(/repositories\s*\{/g, (match) => `${match}\n        ${SUMSUB_MAVEN_REPOSITORY}`);
};

const addSumsubRepositoryToAllProjects = (contents) => {
  if (contents.includes("maven.sumsub.com/repository/maven-public")) {
    return contents;
  }

  if (/allprojects\s*\{\s*repositories\s*\{/.test(contents)) {
    return contents.replace(
      /allprojects\s*\{\s*repositories\s*\{/,
      (match) => `${match}\n        ${SUMSUB_MAVEN_REPOSITORY}`,
    );
  }

  return `${contents}

allprojects {
    repositories {
        ${SUMSUB_MAVEN_REPOSITORY}
    }
}
`;
};

const setMinimumMinSdkVersion = (contents) =>
  contents.replace(
    /(minSdkVersion\s*=\s*findProperty\('android\.minSdkVersion'\)\s*\?:\s*)['"]?(\d+)['"]?/,
    (_, prefix, currentValue) => `${prefix}${Math.max(Number(currentValue), 23)}`,
  );

const addSumsubPackagingExclude = (contents) => {
  if (contents.includes(SUMSUB_PACKAGING_EXCLUDE)) {
    return contents;
  }

  return contents.replace(
    /android\s*\{/,
    (match) => `${match}
    packaging {
        ${SUMSUB_PACKAGING_EXCLUDE}
    }`,
  );
};

const addMlkitDependenciesManifestOverride = (androidManifest) => {
  androidManifest.manifest.$ = {
    ...androidManifest.manifest.$,
    "xmlns:tools": "http://schemas.android.com/tools",
  };

  const application = androidManifest.manifest.application?.[0];

  if (!application) {
    return androidManifest;
  }

  const metaData = application["meta-data"] ?? [];
  application["meta-data"] = metaData.filter(
    (entry) => entry.$?.["android:name"] !== MLKIT_DEPENDENCIES_META_DATA,
  );

  application["meta-data"].push({
    $: {
      "android:name": MLKIT_DEPENDENCIES_META_DATA,
      "android:value": MLKIT_DEPENDENCIES_VALUE,
      "tools:replace": "android:value",
    },
  });

  return androidManifest;
};

const withSumsubAndroidPreviewSafeArea = (config) =>
  withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const layoutDirectory = path.join(modConfig.modRequest.platformProjectRoot, "app", "src", "main", "res", "layout");
      const layoutPath = path.join(layoutDirectory, "sns_fragment_preview_photo_document.xml");

      fs.mkdirSync(layoutDirectory, { recursive: true });
      fs.writeFileSync(layoutPath, SUMSUB_PREVIEW_LAYOUT);

      return modConfig;
    },
  ]);

const withSumsubAndroidGradle = (config) => {
  config = withAndroidManifest(config, (manifestConfig) => {
    manifestConfig.modResults = addMlkitDependenciesManifestOverride(manifestConfig.modResults);
    return manifestConfig;
  });

  config = withSettingsGradle(config, (settingsConfig) => {
    settingsConfig.modResults.contents = addSumsubRepositoryToRepositoriesBlock(settingsConfig.modResults.contents);
    return settingsConfig;
  });

  config = withProjectBuildGradle(config, (buildGradleConfig) => {
    buildGradleConfig.modResults.contents = addSumsubRepositoryToAllProjects(
      setMinimumMinSdkVersion(buildGradleConfig.modResults.contents),
    );
    return buildGradleConfig;
  });

  return withAppBuildGradle(config, (appBuildGradleConfig) => {
    appBuildGradleConfig.modResults.contents = addSumsubPackagingExclude(appBuildGradleConfig.modResults.contents);
    return appBuildGradleConfig;
  });
};

module.exports = (config) => withSumsubAndroidPreviewSafeArea(withSumsubAndroidGradle(config));
