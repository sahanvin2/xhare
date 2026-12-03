# Preserve SwarmCloud P2P SDK & WebRTC DataChannel classes in R8 release builds
-keep class com.p2pengine.** { *; }
-keep class com.cdnbye.** { *; }
-dontwarn com.p2pengine.**
-dontwarn com.cdnbye.**
