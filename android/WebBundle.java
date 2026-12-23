package com.rafaelbazzolini.brickpocket;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import javax.net.ssl.HttpsURLConnection;

final class WebBundle {
    private static final String UPDATE_URL = "https://github.com/rafaelbazzolini/app-brickgame/releases/download/web-updates/brick-web-v1.zip";
    private static final int MAX_BYTES = 2 * 1024 * 1024;
    private static final String[] FILES = {"index.html", "style.css", "game.js", "revision.txt"};
    private final Map<String, byte[]> files;

    private WebBundle(Map<String, byte[]> files) {
        this.files = files;
    }

    byte[] get(String name) {
        return files.get(name);
    }

    String revision() {
        return new String(get("revision.txt"), StandardCharsets.UTF_8).trim();
    }

    static WebBundle read(File file) throws IOException {
        try (InputStream input = new FileInputStream(file)) {
            return readZip(input);
        }
    }

    static WebBundle readZip(InputStream input) throws IOException {
        Map<String, byte[]> files = new HashMap<>();
        int remaining = MAX_BYTES;
        try (ZipInputStream zip = new ZipInputStream(input)) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                String name = entry.getName();
                boolean allowed = false;
                for (String candidate : FILES) allowed |= candidate.equals(name);
                if (!allowed || entry.isDirectory() || files.containsKey(name)) {
                    throw new IOException("Unexpected update file");
                }
                byte[] bytes = readBytes(zip, remaining);
                remaining -= bytes.length;
                if (bytes.length == 0) throw new IOException("Empty update file");
                files.put(name, bytes);
            }
        }
        WebBundle bundle = new WebBundle(files);
        if (files.size() != FILES.length || !bundle.revision().matches("[0-9a-f]{40}")) {
            throw new IOException("Invalid update bundle");
        }
        return bundle;
    }

    static byte[] download() throws IOException {
        URL url = new URL(UPDATE_URL);
        for (int redirects = 0; redirects < 4; redirects++) {
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) ||
                !(host.equals("github.com") || host.equals("release-assets.githubusercontent.com") ||
                  host.equals("objects.githubusercontent.com"))) {
                throw new IOException("Invalid update origin");
            }
            HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setRequestProperty("Accept", "application/octet-stream");
            try {
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400) {
                    String location = connection.getHeaderField("Location");
                    if (location == null) throw new IOException("Missing redirect");
                    url = new URL(url, location);
                } else if (status == 200) {
                    try (InputStream input = connection.getInputStream()) {
                        return readBytes(input, MAX_BYTES);
                    }
                } else {
                    throw new IOException("HTTP " + status);
                }
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }

    static byte[] readBytes(InputStream input, int limit) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        int count;
        while ((count = input.read(chunk)) != -1) {
            if (count > limit - bytes.size()) throw new IOException("Update exceeds size limit");
            bytes.write(chunk, 0, count);
        }
        return bytes.toByteArray();
    }
}
