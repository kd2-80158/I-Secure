import com.google.gson.*;
import java.util.*;
import java.io.*;
import java.nio.file.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Checks supplied responses without making outbound requests. */
final class ContractRunner {
    record Report(String name, boolean passed, List<String> issues) {}
    static JsonElement parse(String text) {
        if (text == null || text.isBlank()) throw new IllegalArgumentException("Empty JSON");
        var reader = new com.google.gson.stream.JsonReader(new StringReader(text));
        reader.setStrictness(Strictness.STRICT);
        var element = JsonParser.parseReader(reader);
        try {
            if (reader.peek() != com.google.gson.stream.JsonToken.END_DOCUMENT)
                throw new IllegalArgumentException("Trailing input");
        } catch (IOException ex) {
            throw new IllegalArgumentException("Invalid JSON");
        }
        return element;
    }

    static String type(JsonElement x) {
        if (x.isJsonNull()) return "null";
        if (x.isJsonObject()) return "object";
        if (x.isJsonArray()) return "array";
        if (x.getAsJsonPrimitive().isBoolean()) return "boolean";
        return x.getAsJsonPrimitive().isNumber() ? "number" : "string";
    }

    static Report check(String name, JsonElement expected, JsonElement actual, boolean exact) {
        var issues = new ArrayList<String>();
        match(expected, actual, exact, "$", issues, 0);
        return new Report(name, issues.isEmpty(), issues);
    }

    private static void match(JsonElement a, JsonElement b, boolean exact,
                              String path, List<String> issues, int depth) {
        if (issues.size() >= 500) {
            if (issues.size() == 500) issues.add("Further mismatches omitted");
            return;
        }
        if (depth > 100) {
            issues.add(path + " · nesting exceeds 100");
        } else if (!type(a).equals(type(b))) {
            issues.add(path + " · expected " + type(a) + ", received " + type(b));
        } else if (a.isJsonObject()) {
            for (var e : a.getAsJsonObject().entrySet()) {
                var next = path + "." + e.getKey();
                var value = b.getAsJsonObject().get(e.getKey());
                if (value == null) issues.add(next + " · missing");
                else match(e.getValue(), value, exact, next, issues, depth + 1);
                if (issues.size() >= 500) break;
            }
        } else if (a.isJsonArray()) {
            var expected = a.getAsJsonArray();
            var actual = b.getAsJsonArray();
            boolean template = expected.size() == 1 && !actual.isEmpty();
            if (!template && expected.size() != actual.size()) {
                issues.add(path + " · array length differs");
                return;
            }
            for (int i = 0; i < actual.size(); i++)
                match(expected.get(template ? 0 : i), actual.get(i), exact,
                      path + "[" + i + "]", issues, depth + 1);
        } else if (exact || path.equals("$.success")) {
            boolean equal = type(a).equals("number")
                ? a.getAsBigDecimal().compareTo(b.getAsBigDecimal()) == 0 : a.equals(b);
            if (!equal) issues.add(path + " · value differs");
        }
    }

    static Report evaluate(String input) {
        var object = parse(input).getAsJsonObject();
        if (!object.has("expected") || !object.has("actual"))
            throw new IllegalArgumentException("Expected both JSON documents");
        return check("Response", object.get("expected"), object.get("actual"),
                     object.has("exact") && object.get("exact").getAsBoolean());
    }

    static int batch(String[] args, PrintStream out) {
        boolean exact = args.length > 1 && args[1].equals("--exact");
        int first = exact ? 2 : 1;
        if (args.length < first + 2) {
            System.err.println("Usage: --check [--exact] expected.json actual1.json [actual2.json ...]");
            return 2;
        }
        var source = Path.of(args[first]);
        var reports = new ArrayList<Report>();
        for (int i = first + 1; i < args.length; i++) {
            var actual = Path.of(args[i]);
            var name = actual.getFileName().toString();
            var expected = Files.isDirectory(source) ? source.resolve(name) : source;
            try {
                if (Files.isSameFile(expected, actual))
                    throw new IllegalArgumentException("Identical input files");
                reports.add(check(name, parse(Files.readString(expected, UTF_8)),
                                  parse(Files.readString(actual, UTF_8)), exact));
            } catch (IOException | RuntimeException e) {
                reports.add(new Report(name, false, List.of(
                    "Check for missing, unreadable, invalid or identical input files.")));
            }
        }
        out.println(Server.JSON.toJson(reports));
        return reports.stream().allMatch(Report::passed) ? 0 : 1;
    }
}
