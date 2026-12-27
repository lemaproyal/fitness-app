package de.lemaproyal.fitness;

import android.net.Uri;
import android.util.Base64;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** Clips und Trainingsstand ausschließlich mit dem gekoppelten PC austauschen. */
final class ClipOrdnerBruecke implements WebViewCompat.WebMessageListener {
    private static final String HEX64 = "[a-f0-9]{64}";
    private static final int ABSCHNITT = 512 * 1024;
    private static final int MAX_ABGLEICH = 32 * 1024;
    private static final ExecutorService NETZ = Executors.newSingleThreadExecutor();
    private final boolean nurAbgleich;

    private ClipOrdnerBruecke(boolean nurAbgleich) {
        this.nurAbgleich = nurAbgleich;
    }

    static void anmelden(WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        Set<String> herkuenfte = new HashSet<>();
        herkuenfte.add("https://" + MainActivity.APP_HOST);
        if (BuildConfig.DEBUG) herkuenfte.add("http://localhost:5173");
        WebViewCompat.addWebMessageListener(webView, "FitnessClipOrdner", herkuenfte, new ClipOrdnerBruecke(false));
        WebViewCompat.addWebMessageListener(webView, "FitnessHeimnetz", herkuenfte, new ClipOrdnerBruecke(true));
    }

    @Override
    public void onPostMessage(@NonNull WebView ansicht, @NonNull WebMessageCompat nachricht,
                              @NonNull Uri herkunft, boolean istHauptseite,
                              @NonNull JavaScriptReplyProxy rueckruf) {
        if (!istHauptseite || nachricht.getType() != WebMessageCompat.TYPE_STRING) return;
        String text = nachricht.getData();
        if (text == null || text.length() > 8192 + (nurAbgleich ? MAX_ABGLEICH : 0)) return;
        NETZ.execute(() -> {
            try {
                JSONObject auftrag = new JSONObject(text);
                JSONObject antwort = new JSONObject().put("id", auftrag.getInt("id"));
                try {
                    if (nurAbgleich != "abgleich".equals(auftrag.getString("aktion"))) {
                        throw new IOException("Falscher Kanal");
                    }
                    ausfuehren(auftrag, antwort);
                    antwort.put("ok", true);
                } catch (IOException | GeneralSecurityException | JSONException e) {
                    antwort.put("fehler", nurAbgleich
                            ? "Abgleich fehlgeschlagen. Läuft der Heimnetz-Abgleich auf dem PC?"
                            : "PC-Clip-Ordner nicht erreichbar. Ist der PC im selben WLAN und der Clip-Ordner gestartet?");
                }
                ansicht.post(() -> rueckruf.postMessage(antwort.toString()));
            } catch (JSONException ungueltig) {
                // Ohne gültige Auftrags-ID gibt es keinen Empfänger.
            }
        });
    }

    private static void ausfuehren(JSONObject auftrag, JSONObject antwort)
            throws JSONException, GeneralSecurityException, IOException {
        JSONObject verbindung = auftrag.getJSONObject("verbindung");
        String token = verbindung.getString("token");
        String fingerabdruck = verbindung.getString("fingerabdruck");
        int port = verbindung.getInt("port");
        if (!token.matches(HEX64) || !fingerabdruck.matches(HEX64) || port != 5174) {
            throw new IOException("Ungültige Verbindung");
        }
        SSLSocketFactory ssl = sichererSocket(fingerabdruck);
        String aktion = auftrag.getString("aktion");
        if ("liste".equals(aktion) || "abgleich".equals(aktion)) {
            byte[] anfrage = null;
            if ("abgleich".equals(aktion)) {
                anfrage = auftrag.getJSONObject("anfrage").toString().getBytes(StandardCharsets.UTF_8);
                if (anfrage.length > MAX_ABGLEICH) throw new IOException("Abgleich zu groß");
            }
            JSONArray adressen = verbindung.getJSONArray("adressen");
            for (int i = 0; i < Math.min(adressen.length(), 8); i++) {
                String adresse = adressen.getString(i);
                if (!privateAdresse(adresse)) continue;
                try {
                    pcAnfragen(antwort, adresse, port, token, ssl, anfrage);
                    return;
                } catch (IOException nichtErreichbar) {
                    // Weitere Schnittstelle des PCs versuchen.
                }
            }
            String adresse = pcImHeimnetzFinden(fingerabdruck, port);
            pcAnfragen(antwort, adresse, port, token, ssl, anfrage);
            return;
        }
        String adresse = auftrag.getString("adresse");
        String clip = auftrag.getString("clip");
        long start = auftrag.getLong("start");
        if (!"abschnitt".equals(aktion) || !privateAdresse(adresse)
                || !clip.matches(HEX64) || start < 0) throw new IOException("Ungültiger Clip-Abruf");
        byte[] daten = abrufen(adresse, port, token, ssl, "/clip/" + clip + "/" + start, ABSCHNITT, null);
        antwort.put("daten", Base64.encodeToString(daten, Base64.NO_WRAP));
    }

    private static void pcAnfragen(JSONObject antwort, String adresse, int port, String token,
                                   SSLSocketFactory ssl, byte[] anfrage) throws IOException, JSONException {
        if (anfrage == null) {
            byte[] liste = abrufen(adresse, port, token, ssl, "/liste", 2 * 1024 * 1024, null);
            antwort.put("dateien", new JSONArray(new String(liste, StandardCharsets.UTF_8)));
        } else {
            byte[] daten = abrufen(adresse, port, token, ssl, "/abgleich", MAX_ABGLEICH, anfrage);
            antwort.put("ergebnis", new JSONObject(new String(daten, StandardCharsets.UTF_8)));
        }
        antwort.put("adresse", adresse);
    }

    private static String pcImHeimnetzFinden(String fingerabdruck, int port) throws IOException {
        byte[] frage = ("fitmit90/" + fingerabdruck + "/" + UUID.randomUUID()).getBytes(StandardCharsets.US_ASCII);
        try (DatagramSocket suche = new DatagramSocket()) {
            suche.setBroadcast(true);
            suche.setSoTimeout(900);
            suche.send(new DatagramPacket(frage, frage.length, InetAddress.getByName("255.255.255.255"), port));
            byte[] daten = new byte[frage.length + 1];
            DatagramPacket antwort = new DatagramPacket(daten, daten.length);
            suche.receive(antwort);
            String adresse = antwort.getAddress().getHostAddress();
            if (antwort.getPort() != port || !privateAdresse(adresse)
                    || !Arrays.equals(frage, Arrays.copyOf(daten, antwort.getLength()))) {
                throw new IOException("Keine passende Antwort aus dem Heimnetz");
            }
            return adresse;
        }
    }

    private static boolean privateAdresse(String adresse) {
        if (BuildConfig.DEBUG && "127.0.0.1".equals(adresse)) return true;
        if (!adresse.matches("(0|[1-9][0-9]{0,2})(\\.(0|[1-9][0-9]{0,2})){3}")) return false;
        String[] teile = adresse.split("\\.");
        for (String teil : teile) if (Integer.parseInt(teil) > 255) return false;
        int zweites = Integer.parseInt(teile[1]);
        return "10".equals(teile[0]) || ("192".equals(teile[0]) && zweites == 168)
                || ("172".equals(teile[0]) && zweites >= 16 && zweites <= 31);
    }

    private static byte[] abrufen(String adresse, int port, String token, SSLSocketFactory ssl,
                                 String pfad, int grenze, byte[] anfrage) throws IOException {
        URL url = new URL("https", adresse, port, pfad);
        HttpsURLConnection verbindung = (HttpsURLConnection) url.openConnection(Proxy.NO_PROXY);
        verbindung.setSSLSocketFactory(ssl);
        // Der gepaarte Fingerabdruck ist die Identität des PCs, unabhängig von seinem IP-Namen.
        verbindung.setHostnameVerifier((host, sitzung) -> adresse.equals(host));
        verbindung.setInstanceFollowRedirects(false);
        verbindung.setConnectTimeout(2000);
        verbindung.setReadTimeout(4000);
        verbindung.setRequestProperty("Authorization", "Bearer " + token);
        try {
            if (anfrage != null) {
                verbindung.setRequestMethod("POST");
                verbindung.setDoOutput(true);
                verbindung.setRequestProperty("Content-Type", "application/json");
                verbindung.setFixedLengthStreamingMode(anfrage.length);
                try (OutputStream ausgang = verbindung.getOutputStream()) {
                    ausgang.write(anfrage);
                }
            }
            if (verbindung.getResponseCode() != 200) throw new IOException("Abruf fehlgeschlagen");
            try (InputStream eingang = verbindung.getInputStream();
                 ByteArrayOutputStream ausgang = new ByteArrayOutputStream()) {
                byte[] puffer = new byte[8192];
                for (int gelesen; (gelesen = eingang.read(puffer)) != -1;) {
                    if (ausgang.size() + gelesen > grenze) throw new IOException("Antwort zu groß");
                    ausgang.write(puffer, 0, gelesen);
                }
                return ausgang.toByteArray();
            }
        } finally {
            verbindung.disconnect();
        }
    }

    private static SSLSocketFactory sichererSocket(String fingerabdruck) throws GeneralSecurityException {
        byte[] erwartet = new byte[32];
        for (int i = 0; i < erwartet.length; i++) {
            erwartet[i] = (byte) Integer.parseInt(fingerabdruck.substring(i * 2, i * 2 + 2), 16);
        }
        X509TrustManager pc = new X509TrustManager() {
            @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }

            @Override public void checkClientTrusted(X509Certificate[] kette, String typ)
                    throws CertificateException {
                throw new CertificateException("Kein Client-Zertifikat erwartet");
            }

            @Override public void checkServerTrusted(X509Certificate[] kette, String typ)
                    throws CertificateException {
                if (kette == null || kette.length == 0) throw new CertificateException("PC-Zertifikat fehlt");
                kette[0].checkValidity();
                try {
                    byte[] gesehen = MessageDigest.getInstance("SHA-256").digest(kette[0].getEncoded());
                    if (!MessageDigest.isEqual(erwartet, gesehen)) {
                        throw new CertificateException("Das PC-Zertifikat passt nicht zur Verbindung");
                    }
                } catch (java.security.NoSuchAlgorithmException e) {
                    throw new CertificateException(e);
                }
            }
        };
        SSLContext tls = SSLContext.getInstance("TLS");
        tls.init(null, new TrustManager[]{pc}, null);
        return tls.getSocketFactory();
    }
}
