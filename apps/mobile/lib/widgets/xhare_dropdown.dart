import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../core/theme/xhare_icons.dart';
import '../core/theme/xhare_theme.dart';

/// A single option rendered by [XhareDropdown] and [XhareDropdownFormField].
@immutable
class XhareDropdownItem<T> {
  final T value;
  final String label;
  final String? subtitle;
  final IconData? icon;
  final bool enabled;

  const XhareDropdownItem({
    required this.value,
    required this.label,
    this.subtitle,
    this.icon,
    this.enabled = true,
  });
}

/// Premium menu-anchored select control.
///
/// The trigger mirrors the XHARE surface language (soft fill, hairline border,
/// rotating chevron and primary focus ring) while the menu is measured against
/// the viewport so it opens above the trigger when vertical room is short.
class XhareDropdown<T> extends StatefulWidget {
  final T? value;
  final List<XhareDropdownItem<T>> items;
  final ValueChanged<T?>? onChanged;
  final String? hint;
  final String? semanticsLabel;
  final Widget? prefixIcon;
  final bool enabled;
  final bool dense;
  final bool? searchable;
  final double? width;
  final bool hasError;

  const XhareDropdown({
    super.key,
    this.value,
    required this.items,
    this.onChanged,
    this.hint,
    this.semanticsLabel,
    this.prefixIcon,
    this.enabled = true,
    this.dense = false,
    this.searchable,
    this.width,
    this.hasError = false,
  });

  @override
  State<XhareDropdown<T>> createState() => _XhareDropdownState<T>();
}

class _XhareDropdownState<T> extends State<XhareDropdown<T>> {
  final MenuController _menuController = MenuController();
  final FocusNode _focusNode = FocusNode();
  final GlobalKey _triggerKey = GlobalKey();
  bool _isOpen = false;
  bool _hasFocus = false;
  bool _openAbove = false;
  double _triggerWidth = 220;

  bool get _searchable => widget.searchable ?? widget.items.length > 12;
  bool get _enabled => widget.enabled && widget.onChanged != null;
  double get _rowHeight => widget.dense ? 36 : 40;

  XhareDropdownItem<T>? get _selected {
    for (final item in widget.items) {
      if (item.value == widget.value) return item;
    }
    return null;
  }

  double get _estimatedMenuHeight => math.min(
        380.0,
        widget.items.length * _rowHeight +
            math.max(0, widget.items.length - 1) * 2 +
            (_searchable ? 58.0 : 14.0),
      );

  @override
  void dispose() {
    _focusNode.dispose();
    super.dispose();
  }

  void _measure() {
    final box = _triggerKey.currentContext?.findRenderObject();
    if (box is! RenderBox || !box.hasSize) return;
    final origin = box.localToGlobal(Offset.zero);
    final media = MediaQuery.of(context);
    final top = origin.dy;
    final bottom = origin.dy + box.size.height;
    final usableTop = media.padding.top + 8;
    final usableBottom = media.size.height - media.padding.bottom - 8;
    final spaceBelow = usableBottom - bottom;
    final spaceAbove = top - usableTop;
    _triggerWidth = box.size.width;
    _openAbove = spaceBelow < _estimatedMenuHeight && spaceAbove > spaceBelow;
  }

  void _toggleMenu() {
    if (!_enabled) return;
    if (_menuController.isOpen) {
      _menuController.close();
      return;
    }
    _measure();
    setState(() {});
    _menuController.open();
  }

  void _handleSelect(XhareDropdownItem<T> item) {
    if (!item.enabled) return;
    _menuController.close();
    widget.onChanged?.call(item.value);
    _focusNode.requestFocus();
  }

  void _handleOpen() {
    if (mounted) setState(() => _isOpen = true);
  }

  void _handleClose() {
    if (mounted) setState(() => _isOpen = false);
  }

  KeyEventResult _handleTriggerKey(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent) return KeyEventResult.ignored;
    switch (event.logicalKey) {
      case LogicalKeyboardKey.enter:
      case LogicalKeyboardKey.space:
      case LogicalKeyboardKey.arrowDown:
        _toggleMenu();
        return KeyEventResult.handled;
      case LogicalKeyboardKey.escape:
        if (_menuController.isOpen) {
          _menuController.close();
          return KeyEventResult.handled;
        }
    }
    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final selected = _selected;
    final screenW = MediaQuery.of(context).size.width;
    final menuWidth = math.min(screenW - 24.0, math.max(248.0, _triggerWidth));
    final focusOutline = Theme.of(context).brightness == Brightness.dark
        ? Colors.white54
        : Colors.black54;
    final trigger = Semantics(
      button: true,
      enabled: _enabled,
      expanded: _isOpen,
      label: widget.semanticsLabel ?? selected?.label ?? widget.hint ?? 'Select',
      value: selected?.label,
      child: MouseRegion(
        cursor: _enabled ? SystemMouseCursors.click : SystemMouseCursors.basic,
        child: Opacity(
          opacity: _enabled ? 1 : 0.45,
          child: GestureDetector(
            onTap: _toggleMenu,
            child: AnimatedContainer(
              key: _triggerKey,
              duration: const Duration(milliseconds: 160),
              curve: Curves.easeOutCubic,
              height: widget.dense ? 44 : 46,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              decoration: BoxDecoration(
                color: palette.surface2,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: widget.hasError
                      ? palette.danger
                      : (_hasFocus || _isOpen ? focusOutline : palette.menuBorder),
                  width: (_hasFocus || _isOpen) ? 1.4 : 1,
                ),
              ),
              child: Row(
                mainAxisSize: widget.width == null ? MainAxisSize.min : MainAxisSize.max,
                children: [
                  if (widget.prefixIcon != null) ...[
                    widget.prefixIcon!,
                    const SizedBox(width: 8),
                  ],
                  Flexible(
                    child: Text(
                      selected?.label ?? widget.hint ?? '',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w600,
                        color: selected == null ? palette.textMuted : palette.menuText,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  AnimatedRotation(
                    turns: _isOpen ? 0.5 : 0,
                    duration: const Duration(milliseconds: 180),
                    curve: Curves.easeOutCubic,
                    child: Icon(
                      XhareIcons.angleDown,
                      size: 16,
                      color: _enabled
                          ? palette.textMuted
                          : palette.textMuted.withValues(alpha: 0.45),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );

    final anchor = MenuAnchor(
      controller: _menuController,
      useRootOverlay: true,
      consumeOutsideTap: true,
      onOpen: _handleOpen,
      onClose: _handleClose,
      childFocusNode: _focusNode,
      alignmentOffset: Offset(0, _openAbove ? -(_estimatedMenuHeight + 6) : 6),
      style: MenuStyle(
        backgroundColor: WidgetStatePropertyAll<Color>(palette.menuBg),
        surfaceTintColor: const WidgetStatePropertyAll<Color>(Colors.transparent),
        shadowColor: WidgetStatePropertyAll<Color>(palette.shadow),
        elevation: const WidgetStatePropertyAll<double>(16),
        padding: const WidgetStatePropertyAll<EdgeInsetsGeometry>(EdgeInsets.all(6)),
        minimumSize: WidgetStatePropertyAll<Size>(Size(menuWidth, 0)),
        side: WidgetStatePropertyAll<BorderSide>(BorderSide(color: palette.menuBorder)),
        shape: WidgetStatePropertyAll<OutlinedBorder>(
          RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        ),
        alignment: AlignmentDirectional.bottomStart,
      ),
      menuChildren: [
        _XhareMenuContent<T>(
          items: widget.items,
          selectedValue: widget.value,
          dense: widget.dense,
          searchable: _searchable,
          width: menuWidth - 12,
          onSelected: _handleSelect,
        ),
      ],
      builder: (context, controller, child) => Focus(
        focusNode: _focusNode,
        onFocusChange: (value) => setState(() => _hasFocus = value),
        onKeyEvent: _handleTriggerKey,
        child: trigger,
      ),
    );

    return widget.width == null ? anchor : SizedBox(width: widget.width, child: anchor);
  }
}

class _XhareMenuContent<T> extends StatefulWidget {
  final List<XhareDropdownItem<T>> items;
  final T? selectedValue;
  final bool dense;
  final bool searchable;
  final double width;
  final ValueChanged<XhareDropdownItem<T>> onSelected;

  const _XhareMenuContent({
    required this.items,
    required this.selectedValue,
    required this.dense,
    required this.searchable,
    required this.width,
    required this.onSelected,
  });

  @override
  State<_XhareMenuContent<T>> createState() => _XhareMenuContentState<T>();
}

class _XhareMenuContentState<T> extends State<_XhareMenuContent<T>> {
  final TextEditingController _searchCtrl = TextEditingController();
  final FocusNode _searchFocusNode = FocusNode(skipTraversal: true);
  String _query = '';

  @override
  void dispose() {
    _searchCtrl.dispose();
    _searchFocusNode.dispose();
    super.dispose();
  }

  List<XhareDropdownItem<T>> get _filtered {
    if (_query.isEmpty) return widget.items;
    final q = _query.toLowerCase();
    return widget.items
        .where((item) =>
            item.label.toLowerCase().contains(q) ||
            (item.subtitle?.toLowerCase().contains(q) ?? false))
        .toList();
  }

  void _selectFirst() {
    final filtered = _filtered;
    if (filtered.isEmpty) return;
    final first = filtered.firstWhere(
      (item) => item.enabled,
      orElse: () => filtered.first,
    );
    widget.onSelected(first);
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final filtered = _filtered;
    final rowHeight = widget.dense ? 36.0 : 40.0;

    return SizedBox(
      width: widget.width,
      child: TweenAnimationBuilder<double>(
        tween: Tween<double>(begin: 0, end: 1),
        duration: const Duration(milliseconds: 150),
        curve: Curves.easeOutCubic,
        builder: (context, t, child) => Opacity(
          opacity: t,
          child: Transform.scale(
            scale: 0.96 + (0.04 * t),
            alignment: AlignmentDirectional.topCenter,
            child: child,
          ),
        ),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 380),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (widget.searchable) ...[
                TextField(
                  controller: _searchCtrl,
                  focusNode: _searchFocusNode,
                  onChanged: (value) => setState(() => _query = value),
                  onSubmitted: (_) => _selectFirst(),
                  style: TextStyle(color: palette.menuText, fontSize: 12.5, fontWeight: FontWeight.w600),
                  decoration: InputDecoration(
                    isDense: true,
                    hintText: 'Search...',
                    hintStyle: TextStyle(color: palette.textMuted, fontSize: 12.5),
                    prefixIcon: Icon(XhareIcons.search, size: 15, color: palette.textMuted),
                    prefixIconConstraints: const BoxConstraints(minWidth: 32, minHeight: 0),
                    suffixIcon: _query.isEmpty
                        ? null
                        : IconButton(
                            icon: Icon(XhareIcons.cross, size: 13, color: palette.textMuted),
                            onPressed: () {
                              _searchCtrl.clear();
                              setState(() => _query = '');
                            },
                          ),
                    filled: true,
                    fillColor: palette.surface2,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: BorderSide(color: palette.menuBorder),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: BorderSide(color: palette.menuBorder),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: BorderSide(
                        color: Theme.of(context).brightness == Brightness.dark ? Colors.white54 : Colors.black54,
                        width: 1.4,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 4),
              ],
              Flexible(
                child: filtered.isEmpty
                    ? Padding(
                        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
                        child: Text(
                          'No results found',
                          style: TextStyle(color: palette.textMuted, fontSize: 12),
                        ),
                      )
                    : ListView.separated(
                        shrinkWrap: true,
                        padding: EdgeInsets.zero,
                        itemCount: filtered.length,
                        separatorBuilder: (_, _) => const SizedBox(height: 2),
                        itemBuilder: (context, index) {
                          final item = filtered[index];
                          final selected = item.value == widget.selectedValue;
                          final activeTint = Theme.of(context).brightness == Brightness.dark
                              ? Colors.white.withValues(alpha: 0.12)
                              : Colors.black.withValues(alpha: 0.08);
                          final itemText = TextStyle(
                            fontSize: 13,
                            fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                            color: palette.menuText,
                          );
                          final subtitle = item.subtitle;
                          return MenuItemButton(
                            onPressed: item.enabled ? () => widget.onSelected(item) : null,
                            semanticsLabel: item.subtitle == null
                                ? item.label
                                : '${item.label}, ${item.subtitle}',
                            leadingIcon: item.icon == null
                                ? null
                                : Icon(
                                    item.icon,
                                    size: 18,
                                    color: selected ? palette.menuText : palette.textMuted,
                                  ),
                            trailingIcon: selected
                                ? Icon(Icons.check_rounded, size: 18, color: palette.menuText)
                                : null,
                            style: MenuItemButton.styleFrom(
                              foregroundColor: palette.menuText,
                              backgroundColor: selected ? activeTint : Colors.transparent,
                              overlayColor: palette.menuHover,
                              minimumSize: Size(0, rowHeight),
                              maximumSize: Size(double.infinity, rowHeight),
                              padding: const EdgeInsets.symmetric(horizontal: 10),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              visualDensity: VisualDensity.compact,
                              alignment: Alignment.centerLeft,
                            ),
                            child: Align(
                              alignment: Alignment.centerLeft,
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Text(item.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: itemText),
                                  if (subtitle != null)
                                    Text(
                                      subtitle,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w500,
                                        color: selected
                                            ? palette.menuText.withValues(alpha: 0.8)
                                            : palette.textMuted,
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Form-aware wrapper around [XhareDropdown] with validator, autovalidation,
/// onSaved, didChange state syncing and a danger error border.
class XhareDropdownFormField<T> extends FormField<T> {
  XhareDropdownFormField({
    super.key,
    super.initialValue,
    required List<XhareDropdownItem<T>> items,
    ValueChanged<T?>? onChanged,
    super.validator,
    super.autovalidateMode = AutovalidateMode.disabled,
    super.onSaved,
    super.onReset,
    super.forceErrorText,
    String? label,
    String? hint,
    Widget? prefixIcon,
    bool enabled = true,
    bool dense = false,
    bool? searchable,
    double? width,
  }) : super(
          builder: (state) => Builder(
            builder: (context) {
              final palette = context.palette;
              return Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (label != null) ...[
                    Text(
                      label,
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: palette.textMuted,
                      ),
                    ),
                    const SizedBox(height: 5),
                  ],
                  XhareDropdown<T>(
                    value: state.value,
                    items: items,
                    hint: hint,
                    prefixIcon: prefixIcon,
                    enabled: enabled,
                    dense: dense,
                    searchable: searchable,
                    width: width,
                    hasError: state.hasError,
                    onChanged: enabled
                        ? (value) {
                            state.didChange(value);
                            onChanged?.call(value);
                          }
                        : null,
                  ),
                  if (state.hasError) ...[
                    const SizedBox(height: 5),
                    Text(
                      state.errorText ?? '',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: palette.danger,
                      ),
                    ),
                  ],
                ],
              );
            },
          ),
        );
}