import com.google.gson.*;
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.util.*;
import static java.nio.charset.StandardCharsets.UTF_8;

public class Server {
    static final Gson JSON = new GsonBuilder().serializeNulls().create();
    static final int MAX_BYTES = 12 * 1024 * 1024;

    public static void main(String[] args) throws Exception {
        if (args.length > 0 && args[0].equals("--check")) {
            System.exit(ContractRunner.batch(args, System.out));
            return;
        }
        if (args.length > 0 && args[0].equals("--stdio")) {
            var report = ContractRunner.evaluate(new String(System.in.readAllBytes(), UTF_8));
            System.out.println(JSON.toJson(report));
            return;
        }
        int port = args.length == 0 ? 8765 : Integer.parseInt(args[0]);
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 12);
        server.createContext("/", Server::handle);
        server.start();
        System.out.println("I Secure at http://127.0.0.1:" + port);
    }

    static byte[] resource(String path) throws IOException {
        try (var stream = Server.class.getResourceAsStream(path)) {
            return Objects.requireNonNull(stream).readAllBytes();
        }
    }

    static String playbooks(String module) throws IOException {
        var rows = ContractRunner.parse(new String(resource("/playbooks.json"), UTF_8)).getAsJsonArray();
        var selected = new JsonArray();
        for (var row : rows) {
            var fields = row.getAsJsonArray();
            String name = fields.get(0).getAsString();
            if (!module.isBlank() && !module.equalsIgnoreCase(name)) continue;
            var entry = new JsonObject();
            String[] keys = {"module", "title", "steps", "expected", "type"};
            for (int i = 0; i < keys.length; i++) entry.add(keys[i], fields.get(i));
            selected.add(entry);
        }
        return JSON.toJson(Map.of("count", selected.size(), "cases", selected));
    }

    static void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            var path = exchange.getRequestURI().getPath();
            var headers = exchange.getResponseHeaders();
            headers.set("Cache-Control", "no-store");
            headers.set("Content-Security-Policy", "default-src 'self'; connect-src 'self' https:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
            headers.set("X-Content-Type-Options", "nosniff");
            headers.set("Content-Type", "application/json; charset=utf-8");
            var method = exchange.getRequestMethod();
            int status = 200;
            byte[] bytes;
            if (path.equals("/api/check") && method.equals("POST")) {
                try {
                    var raw = exchange.getRequestBody().readNBytes(MAX_BYTES + 1);
                    if (raw.length > MAX_BYTES) {
                        exchange.sendResponseHeaders(413, -1);
                        return;
                    }
                    bytes = JSON.toJson(ContractRunner.evaluate(new String(raw, UTF_8))).getBytes(UTF_8);
                } catch (RuntimeException e) {
                    status = 400;
                    bytes = "{\"error\":\"Invalid comparison input\"}".getBytes(UTF_8);
                }
            } else if (path.equals("/api/playbooks") && method.equals("GET")) {
                String query = exchange.getRequestURI().getRawQuery();
                String module = "";
                if (query != null) {
                    for (String pair : query.split("&"))
                        if (pair.startsWith("module=")) module = URLDecoder.decode(pair.substring(7), UTF_8);
                }
                bytes = playbooks(module).getBytes(UTF_8);
            } else {
                if (path.equals("/")) path = "/index.html";
                if (!method.equals("GET") || !Set.of("/app.js","/app.css","/index.html").contains(path)) {
                    exchange.sendResponseHeaders(404, -1);
                    return;
                }
                headers.set("Content-Type", path.endsWith("js") ? "text/javascript" :
                    path.endsWith("css") ? "text/css" : "text/html; charset=utf-8");
                bytes = resource("/public" + path);
            }
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
        }
    }
}
