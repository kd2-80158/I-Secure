import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.junit.jupiter.api.Assertions.*;
import java.nio.file.*;
import java.io.*;

class ContractRunnerTest {
    @Test void softAssertions() {
        var r = ContractRunner.evaluate("""
          {"expected":{"success":true,"rows":[{"id":1}],"note":null},
           "actual":{"success":false,"rows":[{"id":5},{"id":"5"}]}}
          """);
        assertFalse(r.passed());
        assertEquals(3,r.issues().size());
        assertTrue(r.issues().get(1).contains("$.rows[1].id"));
    }
    @Test void numericPrecision() {
        assertFalse(ContractRunner.evaluate("""
          {"expected":9007199254740993,"actual":9007199254740992,"exact":true}
          """).passed());
    }
    @Test void strictJson() {
        assertThrows(RuntimeException.class,()->ContractRunner.parse("{bad}"));
        assertThrows(RuntimeException.class,()->ContractRunner.parse("{} true"));
    }
    @Test void cases() throws Exception {
        assertEquals(24,ContractRunner.parse(Server.playbooks("")).getAsJsonObject().get("count").getAsInt());
        assertEquals(6,ContractRunner.parse(Server.playbooks("OCR")).getAsJsonObject().get("count").getAsInt());
    }
    @Test void pairedFiles(@TempDir Path base) throws Exception {
        var dir = Files.createDirectory(base.resolve("expected"));
        Files.writeString(dir.resolve("a.json"),"1");
        Files.writeString(dir.resolve("b.json"),"3");
        var a = Files.writeString(base.resolve("a.json"),"2");
        var b = Files.writeString(base.resolve("b.json"),"3");
        var buffer = new ByteArrayOutputStream();
        int code = ContractRunner.batch(new String[]{"--check","--exact",dir.toString(),a.toString(),b.toString()}, new PrintStream(buffer));
        assertEquals(1,code);
        var rows = ContractRunner.parse(buffer.toString()).getAsJsonArray();
        assertFalse(rows.get(0).getAsJsonObject().get("passed").getAsBoolean());
        assertTrue(rows.get(1).getAsJsonObject().get("passed").getAsBoolean());
    }
}
