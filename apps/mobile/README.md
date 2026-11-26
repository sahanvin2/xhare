# XHARE Mobile (`apps/mobile`)

Cross-platform Flutter client for [xhare.cc](https://xhare.cc), built with Flutter 3.50+ and wired directly to `@xhare/api` (`/api/v1`) and Socket.IO (`/messages`, `/notifications`).

## Environment Configuration

Override the API origin at build or launch time with `--dart-define`:

```bash
# Chrome web preview against local NestJS API
flutter run -d chrome

# Android emulator (automatically defaults to http://10.0.2.2:3001/api/v1)
flutter run -d android

# Production VPS build
flutter build apk --release --dart-define=XHARE_API_URL=https://xhare.cc/api/v1
```

## Verification

```bash
flutter pub get
flutter analyze
flutter test
flutter build web --no-wasm-dry-run
```
