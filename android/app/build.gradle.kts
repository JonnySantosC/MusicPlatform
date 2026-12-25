plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Sign with your own key when given one, so updates install over each other.
val keystore: String? = System.getenv("MONKEY_KEYSTORE")

android {
    namespace = "com.monkey.music"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.monkey.music"
        minSdk = 26
        targetSdk = 35
        // Always higher than the last build, so it installs as an update.
        // Minutes since 2020, so builds made a minute or more apart differ.
        versionCode = ((System.currentTimeMillis() - 1_577_836_800_000) / 60_000).toInt()
        versionName = "1.0"
    }

    // One small APK per processor type: phones are arm64.
    splits {
        abi {
            isEnable = true
            reset()
            include("arm64-v8a", "x86_64")
            isUniversalApk = false
        }
    }

    signingConfigs {
        if (keystore != null) {
            create("own") {
                storeFile = file(keystore)
                storePassword = System.getenv("MONKEY_KEYSTORE_PASSWORD")
                keyAlias = "monkey"
                keyPassword = System.getenv("MONKEY_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName(if (keystore != null) "own" else "debug")
            if (keystore == null) {
                logger.warn("WARNING: no MONKEY_KEYSTORE, so this APK is signed with a test key. It will not update an installed Monkey Music.")
            }
        }
    }

    // yt-dlp's Python has to be unpacked on the phone to run.
    packaging { jniLibs { useLegacyPackaging = true } }

    buildFeatures { buildConfig = true }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    sourceSets.getByName("main").assets.srcDir(layout.buildDirectory.dir("webAssets"))

    lint { abortOnError = true; checkReleaseBuilds = false }
}

// The web app built by `npm run build` is shipped inside the APK.
val copyWebApp = tasks.register<Sync>("copyWebApp") {
    val dist = rootProject.file("../dist")
    doFirst { check(dist.resolve("index.html").exists()) { "Run `npm run build` in the project folder first." } }
    from(dist)
    into(layout.buildDirectory.dir("webAssets/www"))
}
tasks.named("preBuild") { dependsOn(copyWebApp) }

dependencies {
    implementation("io.github.junkfood02.youtubedl-android:library:0.18.1")
    implementation("org.nanohttpd:nanohttpd:2.3.1")
    // For outside addresses: it connects only to what was checked.
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
