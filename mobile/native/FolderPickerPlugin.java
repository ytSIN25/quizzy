package com.quizzy.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Lets the web app pick a folder (Storage Access Framework), keep access to it, and read its .json files. */
@CapacitorPlugin(name = "FolderPicker")
public class FolderPickerPlugin extends Plugin {

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "onPicked");
    }

    @ActivityCallback
    private void onPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("cancelled");
            return;
        }
        Uri tree = result.getData().getData();
        try {
            // keep read access after app restarts
            getContext().getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException ignored) { }
        JSObject ret = new JSObject();
        ret.put("uri", tree.toString());
        ret.put("name", folderName(tree));
        call.resolve(ret);
    }

    @PluginMethod
    public void readJsonFiles(PluginCall call) {
        String uriStr = call.getString("uri");
        if (uriStr == null) { call.reject("uri is required"); return; }
        Uri tree = Uri.parse(uriStr);
        ContentResolver cr = getContext().getContentResolver();
        JSArray files = new JSArray();
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            String[] cols = { DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME };
            try (Cursor c = cr.query(children, cols, null, null, null)) {
                while (c != null && c.moveToNext()) {
                    String id = c.getString(0);
                    String name = c.getString(1);
                    if (name == null || !name.toLowerCase().endsWith(".json")) continue;
                    Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, id);
                    JSObject f = new JSObject();
                    f.put("name", name);
                    f.put("text", readText(cr, doc));
                    files.put(f);
                }
            }
        } catch (Exception e) {
            call.reject("Cannot read folder (pick it again if it was moved): " + e.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("files", files);
        call.resolve(ret);
    }

    private static String readText(ContentResolver cr, Uri uri) throws Exception {
        try (InputStream in = cr.openInputStream(uri); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static String folderName(Uri tree) {
        String id = DocumentsContract.getTreeDocumentId(tree); // e.g. "primary:Documents/Quizzes"
        int i = Math.max(id.lastIndexOf('/'), id.lastIndexOf(':'));
        return i >= 0 && i < id.length() - 1 ? id.substring(i + 1) : id;
    }
}
