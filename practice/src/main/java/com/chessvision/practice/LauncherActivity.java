package com.chessvision.practice;
import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
public final class LauncherActivity extends Activity {
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        startActivity(new Intent(this,PracticeActivity.class));
        finish();
    }
}
