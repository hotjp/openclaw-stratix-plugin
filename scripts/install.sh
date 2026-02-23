#!/bin/bash

set -e

echo "🚀 Installing OpenClaw Stratix Plugin..."

PLUGIN_DIR="$HOME/.openclaw/extensions/stratix"

# Remove existing installation
if [ -d "$PLUGIN_DIR" ]; then
    echo "🗑️  Removing existing installation..."
    rm -rf "$PLUGIN_DIR"
fi

# Create plugin directory
mkdir -p "$PLUGIN_DIR"

# Copy plugin files
echo "📦 Copying plugin files..."
cp -r dist "$PLUGIN_DIR/"
cp package.json "$PLUGIN_DIR/"
cp openclaw.plugin.json "$PLUGIN_DIR/" 2>/dev/null || true

echo "✅ Plugin installed to: $PLUGIN_DIR"
echo ""
echo "📝 Next steps:"
echo "   1. Configure OpenClaw Gateway with Stratix channel settings"
echo "   2. Restart OpenClaw Gateway: openclaw gateway restart"
