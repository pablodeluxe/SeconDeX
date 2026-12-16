plugins {
    id("com.android.application")
}

android {
    namespace = "com.secondex.companion"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.secondex.companion"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.3.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
        debug {
            applicationIdSuffix = ""
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
