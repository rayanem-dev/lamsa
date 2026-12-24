# Lamsa pour Android (TWA)

Habillage du site https://lamsa.jawladev.com/ par Bubblewrap (paquet `com.jawladev.lamsa`). Possible seulement une fois le site en ligne.

À faire par le propriétaire :
1. Créer sa clé de signature chez lui : `keytool -genkeypair -v -keystore lamsa-android.keystore -alias lamsa -keyalg RSA -keysize 2048 -validity 10000`. La sauvegarder.
2. Créer les secrets GitHub `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
3. Mettre les empreintes dans `empreintes.txt`, publier le site, puis lancer le workflow « Android (paquet signé) ».

Jamais de clé ni de mot de passe dans le dépôt.
