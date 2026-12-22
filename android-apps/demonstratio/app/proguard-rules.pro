# Keep line numbers for crash reports (Room/WorkManager stack traces).
-keepattributes SourceFile,LineNumberTable,Signature,InnerClasses,EnclosingMethod,RuntimeVisibleAnnotations,AnnotationDefault

# kotlinx.serialization: @Serializable serializers/companion accessors are
# resolved through generated code; keep model classes intact.
# (kotlinx-serialization, Room, OkHttp and WorkManager ship consumer rules.)
-keep @kotlinx.serialization.Serializable class * { *; }
