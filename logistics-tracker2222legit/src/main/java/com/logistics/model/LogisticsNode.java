package com.logistics.model;

import java.util.Objects;

public class LogisticsNode<T extends Cargo> {
    private String id;
    private NodeType type;

    public enum NodeType { WAREHOUSE, HUB, RETAILER }

    public LogisticsNode(String id, NodeType type) {
        this.id = id;
        this.type = type;
    }

    public String getId() { return id; }
    public NodeType getType() { return type; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof LogisticsNode)) return false;
        LogisticsNode<?> that = (LogisticsNode<?>) o;
        return id.equals(that.id);
    }

    @Override
    public int hashCode() { return Objects.hash(id); }

    @Override
    public String toString() { return id; }
}
