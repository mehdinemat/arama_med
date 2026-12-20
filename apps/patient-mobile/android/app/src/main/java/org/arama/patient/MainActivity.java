package org.arama.patient;

import android.os.Bundle;
import android.os.Build;
import android.view.WindowInsets;
import com.facebook.react.ReactActivity;

public final class MainActivity extends ReactActivity {
    @Override protected String getMainComponentName() { return "AramaPatient"; }
    @Override protected void onCreate(Bundle state) {
        super.onCreate(null);
        if (Build.VERSION.SDK_INT >= 35) {
            findViewById(android.R.id.content).setOnApplyWindowInsetsListener((view,insets) -> {
                android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                return insets;
            });
        }
    }
}
