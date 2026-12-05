package com.chessvision.mobile.v23;

import android.content.Context;
import android.os.Build;
import android.util.Log;
import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;

/** Android-process UCI transport. No native engine is loaded during Activity.onCreate. */
public final class StockfishHost {
    private static final String TAG="ChessVisionUCI";
    private static Process process;
    private static OutputStreamWriter writer;
    private static Thread reader;
    private static final StringBuilder output = new StringBuilder();
    private static final int BUFFER_LIMIT = 262144;

    private StockfishHost() {}

    public static synchronized String handleCommand(Context context, String command) {
        if ("CV_START".equals(command)) return start(context);
        if ("CV_STOP".equals(command)) { stop(); return "OK"; }
        if ("CV_POLL".equals(command)) return poll();
        if (command != null && command.startsWith("CV_SEND:")) return send(command.substring(8));
        return "ERR:UNRECOGNIZED";
    }

    private static synchronized String start(Context context) {
        stop();
        try {
            boolean supportedAbi = false;
            for (String abi : Build.SUPPORTED_ABIS) {
                if ("arm64-v8a".equals(abi) || "x86_64".equals(abi)) supportedAbi = true;
            }
            if (!supportedAbi) return "ERR:UNSUPPORTED_ABI";
            File executable = new File(context.getApplicationInfo().nativeLibraryDir, "libstockfish.so");
            if (!executable.isFile()) return "ERR:ENGINE_NOT_EXTRACTED";
            if (!executable.canExecute()) return "ERR:ENGINE_NOT_EXECUTABLE";
            ProcessBuilder builder = new ProcessBuilder(executable.getAbsolutePath());
            builder.redirectErrorStream(true);
            process = builder.start();
            Log.i(TAG,"Stockfish native started as UCI process");
            writer = new OutputStreamWriter(process.getOutputStream(), StandardCharsets.UTF_8);
            Process current = process;
            reader = new Thread(() -> readOutput(current), "ChessVision-Stockfish-UCI");
            reader.setDaemon(true);
            reader.start();
            return "OK";
        } catch (Exception e) {
            Log.e(TAG,"Stockfish native start failed",e);
            stop();
            return "ERR:START:" + e.getClass().getSimpleName() + ":" + e.getMessage();
        }
    }

    private static void readOutput(Process current) {
        try (BufferedReader r = new BufferedReader(
                new InputStreamReader(current.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null) {
                synchronized (output) {
                    output.append(line).append('\n');
                    if (output.length() > BUFFER_LIMIT) output.delete(0, output.length() - BUFFER_LIMIT / 2);
                }
            }
        } catch (IOException e) {
            synchronized (output) { output.append("info string UCI stream ended\n"); }
        }
    }

    private static synchronized String send(String command) {
        if (process == null || writer == null) return "ERR:NO_PROCESS";
        if (command.indexOf('\r') >= 0 || command.indexOf('\n') >= 0) return "ERR:INVALID_COMMAND";
        try { writer.write(command); writer.write('\n'); writer.flush(); return "OK"; }
        catch (IOException e) { return "ERR:WRITE:" + e.getMessage(); }
    }

    private static synchronized String poll() {
        String chunk;
        synchronized (output) {
            int count = Math.min(output.length(), 12288);
            chunk = output.substring(0, count);
            output.delete(0, count);
        }
        if (!chunk.isEmpty()) return chunk;
        if (process == null) return "ERR:NO_PROCESS";
        if (!process.isAlive()) return "ERR:ENGINE_EXITED:" + process.exitValue();
        return "";
    }

    public static synchronized void stop() {
        if (writer != null) { try { writer.close(); } catch (IOException ignored) {} writer = null; }
        if (process != null) { process.destroy(); process = null; }
        reader = null;
        synchronized (output) { output.setLength(0); }
    }
}
